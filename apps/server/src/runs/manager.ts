import {
  StartRunInput,
  TERMINAL_STATUSES,
  type AgentRun,
  type BackendAdapter,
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
import { and, asc, desc, eq, gt, inArray, lt } from "drizzle-orm";
import type { Config } from "../config.ts";
import type { Db } from "../db/client.ts";
import { agentRuns, projects, runEvents } from "../db/schema.ts";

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

  constructor(private deps: Deps) {}

  /** Boot: runs left queued/running by a previous process become interrupted. */
  reconcile(): number {
    const res = this.deps.db
      .update(agentRuns)
      .set({ status: "interrupted", endedAt: new Date().toISOString() })
      .where(inArray(agentRuns.status, ["queued", "running"]))
      .run();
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

  start(projectId: string, rawInput: unknown): AgentRun {
    const parsed = StartRunInput.safeParse(rawInput);
    if (!parsed.success) throw new RunError(400, "invalid", parsed.error.issues);
    // model is passed as a CLI flag value: reject a leading "-" or whitespace
    if (!/^[A-Za-z0-9][\w.\[\]:\/-]*$/.test(parsed.data.model)) throw new RunError(400, "invalid");
    const { db, config } = this.deps;
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project) throw new RunError(404, "not_found");
    const active = db
      .select({ id: agentRuns.id })
      .from(agentRuns)
      .where(and(eq(agentRuns.projectId, projectId), inArray(agentRuns.status, ["queued", "running"])))
      .get();
    if (active) throw new RunError(409, "run_active");

    const adapter = this.deps.getAdapter("claude", config);
    const id = randomUUID();
    db.insert(agentRuns)
      .values({
        id,
        projectId,
        personaId: null,
        backend: adapter.id,
        model: parsed.data.model,
        task: parsed.data.task,
        status: "queued",
        createdAt: new Date().toISOString(),
      })
      .run();

    const live: Live = { seq: 0, child: null, stop: null, killTimer: null, done: Promise.resolve() };
    this.live.set(id, live);
    live.done = this.execute(id, adapter, project.repoPath, parsed.data, live)
      .catch((e) => this.deps.log.error(e))
      .finally(() => {
      if (live.killTimer) clearTimeout(live.killTimer);
      this.live.delete(id);
    });
    return this.get(id)!;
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
    this.publish(runId, { kind: "status", run: this.get(runId)! });
  }

  /** Never rejects: any failure kills the child's group and fails the run. */
  private async execute(
    id: string,
    adapter: BackendAdapter,
    cwd: string,
    input: { task: string; model: string },
    live: Live,
  ) {
    try {
      await this.executeInner(id, adapter, cwd, input, live);
    } catch (e) {
      this.deps.log.error(e);
      try {
        if (live.child?.pid) killGroup(live.child.pid, "SIGKILL");
        this.transition(id, "failed", { summary: `internal error: ${(e as Error).message}` });
      } catch (e2) {
        this.deps.log.error(e2);
      }
    }
  }

  private async executeInner(
    id: string,
    adapter: BackendAdapter,
    cwd: string,
    input: { task: string; model: string },
    live: Live,
  ) {
    const { config } = this.deps;
    const runsDir = join(config.DATA_DIR, "runs");
    mkdirSync(runsDir, { recursive: true });
    const jsonl: WriteStream = createWriteStream(join(runsDir, `${id}.jsonl`), { flags: "a" });
    jsonl.on("error", (e) => this.deps.log.error(e));
    const env: Record<string, string> = { NO_COLOR: "1" };
    for (const k of ENV_ALLOWLIST) if (process.env[k] !== undefined) env[k] = process.env[k]!;

    let sessionId: string | undefined;
    let final: { isError: boolean; summary: string | null } | undefined;
    let spawnFailed = false;

    let child: ChildProcess;
    try {
      const { bin, args } = adapter.buildCommand({ ...input, cwd, options: {} });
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
    this.transition(id, status, {
      exitCode: spawnFailed ? null : code,
      sessionId: sessionId ?? null,
      summary: final?.summary ?? null,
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
