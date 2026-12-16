import {
  StartRunInput,
  TERMINAL_STATUSES,
  type AgentRun,
  type BackendAdapter,
  type Persona,
  type RunEvent,
  type RunEventType,
  type RunStatus,
  type StreamMessage,
} from "@agenthub/shared";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream, mkdirSync, type WriteStream } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import type { Config } from "../config.ts";
import type { Db } from "../db/client.ts";
import { agentRuns, projects, runEvents } from "../db/schema.ts";
import { getPersona, listPersonas } from "../personas/service.ts";
import { getSettings } from "../settings/service.ts";
import { commitIfChanged, createWorktree } from "./worktree.ts";

export class RunError extends Error {
  constructor(public statusCode: number, public code: string, public issues?: unknown) {
    super(code);
  }
}

interface Log {
  error(...a: unknown[]): void;
  warn(...a: unknown[]): void;
}

interface Deps {
  db: Db;
  config: Config;
  getAdapter: (id: string, config: Config) => BackendAdapter;
  log: Log;
}

interface Live {
  seq: number;
  child: ChildProcess | null;
  stop: RunStatus | null; // set when cancel or shutdown asked the child to stop
  killTimer: NodeJS.Timeout | null;
  done: Promise<void>;
}

const ENV_ALLOWLIST = ["PATH", "HOME", "LANG", "LC_ALL", "TERM", "TZ", "USER"];
const isTerminal = (s: RunStatus) => TERMINAL_STATUSES.includes(s);

export class RunManager {
  private live = new Map<string, Live>();
  private subs = new Map<string, Set<(m: StreamMessage) => void>>();
  /** Runs launching or running (runId -> personaId); these count toward the caps. */
  private active = new Map<string, string>();
  private statusFns = new Set<(run: AgentRun) => void>();
  private pumping = false;
  private closing = false;

  constructor(private deps: Deps) {}

  /** Boot: runs left running by a previous process become interrupted; queued runs are kept and started. */
  reconcile(): number {
    const res = this.deps.db
      .update(agentRuns)
      .set({ status: "interrupted", endedAt: new Date().toISOString() })
      .where(eq(agentRuns.status, "running"))
      .run();
    this.pump();
    return res.changes;
  }

  get(id: string): AgentRun | undefined {
    return this.deps.db.select().from(agentRuns).where(eq(agentRuns.id, id)).get();
  }

  list(filter: { projectId?: string; status?: RunStatus; limit?: number; before?: string }): AgentRun[] {
    const conds = [];
    if (filter.projectId) conds.push(eq(agentRuns.projectId, filter.projectId));
    if (filter.status) conds.push(eq(agentRuns.status, filter.status));
    if (filter.before) conds.push(lt(agentRuns.createdAt, filter.before));
    return this.deps.db
      .select()
      .from(agentRuns)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(agentRuns.createdAt), desc(agentRuns.id))
      .limit(filter.limit ?? 50)
      .all();
  }

  events(runId: string, since: number, limit: number): RunEvent[] {
    return this.deps.db
      .select()
      .from(runEvents)
      .where(and(eq(runEvents.runId, runId), gt(runEvents.seq, since)))
      .orderBy(asc(runEvents.seq))
      .limit(limit)
      .all()
      .map((r) => ({ ...r, type: r.type as RunEventType, payload: JSON.parse(r.payload) }));
  }

  subscribe(runId: string, fn: (m: StreamMessage) => void): () => void {
    let set = this.subs.get(runId);
    if (!set) this.subs.set(runId, (set = new Set()));
    set.add(fn);
    return () => {
      set!.delete(fn);
      if (!set!.size) this.subs.delete(runId);
    };
  }

  /** Fires after every persisted status transition; a listener error never breaks a run. */
  onStatus(fn: (run: AgentRun) => void): () => void {
    this.statusFns.add(fn);
    return () => this.statusFns.delete(fn);
  }

  start(projectId: string, rawInput: unknown, opts: { originChatId?: string } = {}): AgentRun {
    const parsed = StartRunInput.safeParse(rawInput);
    if (!parsed.success) throw new RunError(400, "invalid", parsed.error.issues);
    const { db } = this.deps;
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project) throw new RunError(404, "not_found");
    const wanted = parsed.data.personaId.toLowerCase();
    const persona =
      getPersona(db, parsed.data.personaId) ?? listPersonas(db).find((p) => p.name.toLowerCase() === wanted);
    if (!persona) throw new RunError(404, "persona_not_found");
    if (persona.isOrchestrator) throw new RunError(400, "orchestrator_persona");

    const id = randomUUID();
    db.insert(agentRuns)
      .values({
        id,
        projectId,
        personaId: persona.id,
        backend: persona.backend,
        model: parsed.data.model ?? persona.model,
        task: parsed.data.task,
        status: "queued",
        originChatId: opts.originChatId ?? null,
        createdAt: new Date().toISOString(),
      })
      .run();
    const created = this.get(id)!;
    for (const fn of this.statusFns) {
      try {
        fn(created);
      } catch (e) {
        this.deps.log.error(e);
      }
    }
    this.pump();
    return this.get(id)!;
  }

  /** 1-based FIFO position among queued runs, or null when the run is not queued. */
  queuePosition(runId: string): number | null {
    const queued = this.deps.db
      .select({ id: agentRuns.id })
      .from(agentRuns)
      .where(eq(agentRuns.status, "queued"))
      .orderBy(asc(agentRuns.createdAt), sql`rowid`)
      .all();
    const i = queued.findIndex((r) => r.id === runId);
    return i < 0 ? null : i + 1;
  }

  /** Starts queued runs FIFO while the global and per-persona caps allow; a capped persona does not block others. */
  pump(): void {
    if (this.closing || this.pumping) return;
    this.pumping = true;
    try {
      const { db } = this.deps;
      const { globalMaxParallel } = getSettings(db);
      const queued = db
        .select()
        .from(agentRuns)
        .where(eq(agentRuns.status, "queued"))
        .orderBy(asc(agentRuns.createdAt), sql`rowid`)
        .all();
      const perPersona = new Map<string, number>();
      for (const pid of this.active.values()) perPersona.set(pid, (perPersona.get(pid) ?? 0) + 1);
      for (const run of queued) {
        if (this.active.size >= globalMaxParallel) break;
        if (this.active.has(run.id)) continue;
        const persona = run.personaId ? getPersona(db, run.personaId) : undefined;
        if (!persona) {
          this.transition(run.id, "failed", { summary: "persona_not_found" });
          continue;
        }
        if ((perPersona.get(persona.id) ?? 0) >= persona.maxParallel) continue;
        perPersona.set(persona.id, (perPersona.get(persona.id) ?? 0) + 1);
        this.launch(run, persona);
      }
    } catch (e) {
      this.deps.log.error(e);
    } finally {
      this.pumping = false;
    }
  }

  private launch(run: AgentRun, persona: Persona) {
    this.active.set(run.id, persona.id);
    const live: Live = { seq: 0, child: null, stop: null, killTimer: null, done: Promise.resolve() };
    this.live.set(run.id, live);
    live.done = this.execute(run, persona, live)
      .catch((e) => this.deps.log.error(e))
      .finally(() => {
        if (live.killTimer) clearTimeout(live.killTimer);
        this.live.delete(run.id);
        this.active.delete(run.id);
        this.pump();
      });
  }

  cancel(runId: string): AgentRun {
    const run = this.get(runId);
    if (!run) throw new RunError(404, "not_found");
    if (isTerminal(run.status)) return run;
    const live = this.live.get(runId);
    if (!live?.child) this.transition(runId, "cancelled");
    else this.stop(live, "cancelled");
    return this.get(runId)!;
  }

  async shutdown(): Promise<void> {
    this.closing = true;
    const all = [...this.live.values()];
    for (const l of all) this.stop(l, "interrupted");
    await Promise.all(all.map((l) => l.done));
  }

  private stop(live: Live, as: RunStatus) {
    if (live.stop || !live.child?.pid) return;
    live.stop = as;
    const pid = live.child.pid;
    killGroup(pid, "SIGTERM");
    live.killTimer = setTimeout(() => killGroup(pid, "SIGKILL"), this.deps.config.RUN_KILL_GRACE_MS);
  }

  private publish(runId: string, msg: StreamMessage) {
    for (const fn of this.subs.get(runId) ?? []) {
      try {
        fn(msg);
      } catch (e) {
        this.deps.log.error(e);
      }
    }
  }

  private emit(runId: string, live: Live, type: RunEventType, payload: unknown) {
    const event: RunEvent = { runId, seq: ++live.seq, ts: new Date().toISOString(), type, payload };
    this.deps.db.insert(runEvents).values({ ...event, payload: JSON.stringify(payload ?? null) }).run();
    this.publish(runId, { kind: "event", event });
  }

  /** The only status writer. Terminal statuses never change. */
  private transition(runId: string, next: RunStatus, patch: Partial<typeof agentRuns.$inferInsert> = {}) {
    const run = this.get(runId);
    if (!run || isTerminal(run.status)) return;
    const set = { ...patch, status: next, ...(isTerminal(next) ? { endedAt: new Date().toISOString() } : {}) };
    this.deps.db.update(agentRuns).set(set).where(eq(agentRuns.id, runId)).run();
    const live = this.live.get(runId);
    if (live) this.emit(runId, live, "status", { status: next });
    const updated = this.get(runId)!;
    this.publish(runId, { kind: "status", run: updated });
    for (const fn of this.statusFns) {
      try {
        fn(updated);
      } catch (e) {
        this.deps.log.error(e);
      }
    }
  }

  /** Never rejects: any failure kills the child's group and fails the run. */
  private async execute(run: AgentRun, persona: Persona, live: Live) {
    try {
      await this.executeInner(run, persona, live);
    } catch (e) {
      this.deps.log.error(e);
      try {
        if (live.child?.pid) killGroup(live.child.pid, "SIGKILL");
        this.transition(run.id, "failed", { summary: `internal error: ${(e as Error).message}` });
      } catch (e2) {
        this.deps.log.error(e2);
      }
    }
  }

  private async executeInner(run: AgentRun, persona: Persona, live: Live) {
    const id = run.id;
    const adapter = this.deps.getAdapter(persona.backend, this.deps.config);
    const project = this.deps.db.select().from(projects).where(eq(projects.id, run.projectId)).get();
    if (!project) {
      this.transition(id, "failed", { summary: "project not found" });
      return;
    }
    let cwd: string;
    try {
      const wt = await createWorktree(this.deps.config, project.repoPath, project.slug, id);
      cwd = wt.worktreePath;
      this.deps.db.update(agentRuns).set({ branch: wt.branch, worktreePath: wt.worktreePath }).where(eq(agentRuns.id, id)).run();
    } catch (e) {
      const msg = `failed to create worktree: ${(e as Error).message}`;
      this.emit(id, live, "stderr", { text: msg });
      this.transition(id, "failed", { summary: msg });
      return;
    }
    // cancelled while the worktree was being created, or the server is going down
    if (isTerminal(this.get(id)!.status)) return;
    if (this.closing) {
      this.transition(id, "interrupted");
      return;
    }
    const input = { task: run.task, model: run.model };
    const { config } = this.deps;
    const runsDir = join(config.DATA_DIR, "runs");
    mkdirSync(runsDir, { recursive: true });
    const jsonl: WriteStream = createWriteStream(join(runsDir, `${id}.jsonl`), { flags: "a" });
    jsonl.on("error", (e) => this.deps.log.error(e));
    const env: Record<string, string> = { NO_COLOR: "1" };
    for (const k of ENV_ALLOWLIST) if (process.env[k] !== undefined) env[k] = process.env[k]!;

    let sessionId: string | undefined;
    let lastText: string | undefined;
    let final: { isError: boolean; summary: string | null } | undefined;
    let spawnFailed = false;

    let child: ChildProcess;
    try {
      const { bin, args } = adapter.buildCommand({
        ...input,
        cwd,
        rolePrompt: persona.rolePrompt || undefined,
        allowedTools: persona.allowedTools,
        options: {},
      });
      child = spawn(bin, args, { cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      this.transition(id, "running", { startedAt: new Date().toISOString() });
      this.emit(id, live, "stderr", { text: `failed to start: ${(e as Error).message}` });
      await finished(jsonl);
      this.transition(id, "failed", { summary: `failed to start: ${(e as Error).message}` });
      return;
    }
    live.child = child;
    this.transition(id, "running", { pid: child.pid ?? null, startedAt: new Date().toISOString() });

    const exit = new Promise<{ code: number | null }>((resolve) => {
      child.on("error", (e) => {
        spawnFailed = true;
        guard(() => this.emit(id, live, "stderr", { text: `failed to start ${adapter.id} CLI: ${e.message}` }));
      });
      child.on("close", (code) => resolve({ code }));
    });

    const guard = (fn: () => void) => {
      try {
        fn();
      } catch (e) {
        this.deps.log.error(e);
      }
    };
    createInterface({ input: child.stdout! }).on("line", (line) =>
      guard(() => {
        jsonl.write(line + "\n");
        for (const ev of adapter.parseLine(line)) {
          if (ev.sessionId) sessionId = ev.sessionId;
          if (ev.final) final = ev.final;
          if (ev.type === "assistant_text") {
            const t = (ev.payload as { text?: unknown } | null)?.text;
            if (typeof t === "string") lastText = t;
          }
          this.emit(id, live, ev.type, ev.payload);
        }
      }),
    );
    createInterface({ input: child.stderr! }).on("line", (line) =>
      guard(() => this.emit(id, live, "stderr", { text: line })),
    );

    const { code } = await exit;
    await finished(jsonl);

    const status: RunStatus = live.stop
      ? live.stop
      : final && !final.isError && code === 0
        ? "succeeded"
        : "failed";
    if (status !== "interrupted") {
      try {
        const first = run.task.split("\n")[0]!.slice(0, 72);
        await commitIfChanged(this.deps.config, cwd, `agent run ${id.slice(0, 8)}: ${first}`);
      } catch (e) {
        this.emit(id, live, "stderr", { text: `commit failed: ${(e as Error).message}` });
      }
    }
    this.transition(id, status, {
      exitCode: spawnFailed ? null : code,
      sessionId: sessionId ?? null,
      summary: final?.summary ?? (lastText ? lastText.slice(0, 2000) : null),
    });
  }
}

function killGroup(pid: number, sig: NodeJS.Signals) {
  try {
    process.kill(-pid, sig);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
  }
}

function finished(ws: WriteStream): Promise<void> {
  return new Promise((resolve) => {
    ws.once("finish", () => resolve());
    ws.once("error", () => resolve());
    ws.end();
  });
}
