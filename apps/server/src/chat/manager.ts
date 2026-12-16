import type { AgentRun, Approval, BackendAdapter, Chat, ChatMessage, ChatStreamMessage, Persona } from "@agenthub/shared";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { and, asc, eq, gt, isNull, max } from "drizzle-orm";
import type { Config } from "../config.ts";
import type { Db } from "../db/client.ts";
import { chatMessages, chats, projects } from "../db/schema.ts";
import { listPersonas } from "../personas/service.ts";
import { ORCHESTRATOR_GUIDE } from "../personas/seed.ts";
import type { ApprovalService } from "../approvals/service.ts";
import type { TokenStore } from "../mcp/tokens.ts";
import type { RunManager } from "../runs/manager.ts";

export class ChatError extends Error {
  constructor(public statusCode: number, public code: string) {
    super(code);
  }
}

interface Log {
  error(...a: unknown[]): void;
}

interface Deps {
  db: Db;
  config: Config;
  getAdapter: (id: string, config: Config) => BackendAdapter;
  runs: RunManager;
  approvals: ApprovalService;
  tokens: TokenStore;
  log: Log;
  /** Port the HTTP server listens on (the claude process calls back into /mcp). */
  port: () => number;
}

interface Turn {
  child: ChildProcess | null;
  stopped: boolean;
  killTimer: NodeJS.Timeout | null;
  done: Promise<void>;
}

const ENV_ALLOWLIST = ["PATH", "HOME", "LANG", "LC_ALL", "TERM", "TZ", "USER"];
const MCP_TOOLS = [
  "list_projects", "get_project", "create_project", "write_spec", "spawn_agent",
  "get_agent_status", "get_agent_output", "cancel_agent", "merge_result", "get_approval",
].map((t) => `mcp__agenthub__${t}`);

/** The orchestrator coordinates only; a persona's allowedTools can never give it these (nor patterns like "Bash(git:*)"). */
export const ORCHESTRATOR_FORBIDDEN_TOOLS = ["Bash", "Write", "Edit", "MultiEdit", "NotebookEdit"];
const isForbidden = (t: string) => ORCHESTRATOR_FORBIDDEN_TOOLS.some((f) => t === f || t.startsWith(`${f}(`));

const now = () => new Date().toISOString();

export class ChatManager {
  private turns = new Map<string, Turn>();
  private queued = new Map<string, string[]>(); // auto-continue texts waiting for the active turn
  private subs = new Map<string, Set<(m: ChatStreamMessage) => void>>();
  private offs: Array<() => void> = [];
  private closing = false;

  constructor(private deps: Deps) {
    const { runs, approvals } = deps;
    this.offs.push(
      runs.onStatus((run: AgentRun) => {
        const chatId = (run as { originChatId?: string | null }).originChatId;
        if (chatId) this.publish(chatId, { kind: "run", run });
      }),
      approvals.onChange((approval: Approval) => {
        if (approval.chatId) this.publish(approval.chatId, { kind: "approval", approval });
      }),
      approvals.onDecided((a: Approval) => this.onDecided(a)),
    );
  }

  get(chatId: string): Chat | undefined {
    return this.deps.db.select().from(chats).where(eq(chats.id, chatId)).get();
  }

  getGlobal(): Chat {
    return this.deps.db.select().from(chats).where(isNull(chats.projectId)).get() ?? this.create(null);
  }

  getForProject(projectId: string): Chat {
    const { db } = this.deps;
    if (!db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).get()) throw new ChatError(404, "not_found");
    return db.select().from(chats).where(eq(chats.projectId, projectId)).get() ?? this.create(projectId);
  }

  private create(projectId: string | null): Chat {
    const ts = now();
    const row = { id: randomUUID(), projectId, sessionId: null, createdAt: ts, updatedAt: ts };
    this.deps.db.insert(chats).values(row).run();
    return row;
  }

  messages(chatId: string, since: number, limit: number): ChatMessage[] {
    return this.deps.db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.chatId, chatId), gt(chatMessages.seq, since)))
      .orderBy(asc(chatMessages.seq))
      .limit(limit)
      .all()
      .map((r) => ({ ...r, meta: r.meta === null ? null : JSON.parse(r.meta) }));
  }

  isActive(chatId: string): boolean {
    return this.turns.has(chatId);
  }

  subscribe(chatId: string, fn: (m: ChatStreamMessage) => void): () => void {
    let set = this.subs.get(chatId);
    if (!set) this.subs.set(chatId, (set = new Set()));
    set.add(fn);
    return () => {
      set!.delete(fn);
      if (!set!.size) this.subs.delete(chatId);
    };
  }

  private publish(chatId: string, m: ChatStreamMessage) {
    for (const fn of this.subs.get(chatId) ?? []) {
      try {
        fn(m);
      } catch (e) {
        this.deps.log.error(e);
      }
    }
  }

  private addMessage(chatId: string, role: ChatMessage["role"], content: string, meta: unknown = null): ChatMessage {
    const { db } = this.deps;
    const seq = (db.select({ m: max(chatMessages.seq) }).from(chatMessages).where(eq(chatMessages.chatId, chatId)).get()?.m ?? 0) + 1;
    const row = { id: randomUUID(), chatId, seq, role, content, meta: meta === null ? null : JSON.stringify(meta), ts: now() };
    db.insert(chatMessages).values(row).run();
    const message: ChatMessage = { ...row, meta };
    this.publish(chatId, { kind: "message", message });
    return message;
  }

  private setMeta(message: ChatMessage, meta: unknown) {
    this.deps.db.update(chatMessages).set({ meta: JSON.stringify(meta) }).where(eq(chatMessages.id, message.id)).run();
    this.publish(message.chatId, { kind: "message", message: { ...message, meta } });
  }

  private orchestrator(): Persona {
    const persona = listPersonas(this.deps.db).find((p) => p.isOrchestrator);
    if (!persona) throw new ChatError(404, "no_orchestrator");
    if (persona.backend !== "claude") throw new ChatError(400, "orchestrator_backend_unsupported");
    return persona;
  }

  send(chatId: string, content: string): ChatMessage {
    const chat = this.get(chatId);
    if (!chat) throw new ChatError(404, "not_found");
    const persona = this.orchestrator();
    if (this.turns.has(chatId)) throw new ChatError(409, "turn_active");
    const message = this.addMessage(chatId, "user", content);
    this.begin(chat, persona, content);
    return message;
  }

  cancel(chatId: string): void {
    this.queued.delete(chatId);
    const turn = this.turns.get(chatId);
    if (turn) this.stop(turn);
  }

  async shutdown(): Promise<void> {
    this.closing = true;
    for (const off of this.offs) off();
    this.queued.clear();
    const all = [...this.turns.values()];
    for (const t of all) this.stop(t);
    await Promise.all(all.map((t) => t.done));
  }

  private stop(turn: Turn) {
    if (turn.stopped) return;
    turn.stopped = true;
    const pid = turn.child?.pid;
    if (!pid) return;
    killGroup(pid, "SIGTERM");
    turn.killTimer = setTimeout(() => killGroup(pid, "SIGKILL"), this.deps.config.RUN_KILL_GRACE_MS);
  }

  /** A decided approval from a chat adds a system note and continues the conversation (queued while a turn runs). */
  private onDecided(a: Approval) {
    if (!a.chatId || this.closing || !this.get(a.chatId)) return;
    const verdict = a.status === "rejected" ? "rejected" : "approved";
    this.addMessage(a.chatId, "system", `Approval ${a.kind} ${verdict}`, { approvalId: a.id, status: a.status });
    // No result content reaches the prompt: the orchestrator reads it by id through get_approval.
    const text = `[Approval ${a.id} (${a.kind}) is now ${a.status}. Call get_approval for details.] Continue.`;
    if (this.turns.has(a.chatId)) {
      const q = this.queued.get(a.chatId) ?? [];
      q.push(text);
      this.queued.set(a.chatId, q);
      return;
    }
    try {
      this.begin(this.get(a.chatId)!, this.orchestrator(), text);
    } catch (e) {
      this.deps.log.error(e);
    }
  }

  private begin(chat: Chat, persona: Persona, text: string) {
    const turn: Turn = { child: null, stopped: false, killTimer: null, done: Promise.resolve() };
    this.turns.set(chat.id, turn);
    this.publish(chat.id, { kind: "turn", active: true });
    turn.done = this.runTurn(chat, persona, text, turn)
      .catch((e) => {
        this.deps.log.error(e);
        this.addMessage(chat.id, "system", `internal error: ${(e as Error).message}`);
      })
      .finally(() => {
        if (turn.killTimer) clearTimeout(turn.killTimer);
        this.turns.delete(chat.id);
        this.publish(chat.id, { kind: "turn", active: false });
        const next = this.queued.get(chat.id);
        this.queued.delete(chat.id);
        if (next?.length && !this.closing) {
          try {
            this.begin(this.get(chat.id)!, this.orchestrator(), next.join("\n"));
          } catch (e) {
            this.deps.log.error(e);
          }
        }
      });
  }

  private async runTurn(chat: Chat, persona: Persona, text: string, turn: Turn) {
    const { db, config, tokens } = this.deps;
    const project = chat.projectId ? db.select().from(projects).where(eq(projects.id, chat.projectId)).get() : undefined;
    const cwd = project?.repoPath ?? join(config.DATA_DIR, "orchestrator");
    mkdirSync(cwd, { recursive: true });
    const tmp = join(config.DATA_DIR, "tmp");
    mkdirSync(tmp, { recursive: true });

    // The token lives only in this 0600 file, never in argv.
    const token = tokens.issue({ chatId: chat.id, projectId: chat.projectId });
    const mcpConfigPath = join(tmp, `mcp-${randomUUID()}.json`);
    try {
      writeFileSync(
        mcpConfigPath,
        JSON.stringify({
          mcpServers: {
            agenthub: { type: "http", url: `http://127.0.0.1:${this.deps.port()}/mcp`, headers: { Authorization: `Bearer ${token}` } },
          },
        }),
        { mode: 0o600 },
      );
      let resume = this.get(chat.id)?.sessionId ?? undefined;
      for (;;) {
        const stale = await this.spawnOnce(chat.id, persona, text, cwd, mcpConfigPath, resume, turn);
        if (!stale) break;
        // Stale session: forget it and retry once without --resume.
        db.update(chats).set({ sessionId: null }).where(eq(chats.id, chat.id)).run();
        resume = undefined;
      }
    } finally {
      tokens.revoke(token);
      rmSync(mcpConfigPath, { force: true });
    }
  }

  /** Runs one claude process. Returns true when the resumed session was rejected (nothing was persisted for it). */
  private async spawnOnce(
    chatId: string,
    persona: Persona,
    text: string,
    cwd: string,
    mcpConfigPath: string,
    resume: string | undefined,
    turn: Turn,
  ): Promise<boolean> {
    if (turn.stopped) return false;
    const { config, db } = this.deps;
    const adapter = this.deps.getAdapter("claude", config);
    const { bin, args } = adapter.buildCommand({
      task: text,
      model: persona.model,
      cwd,
      rolePrompt: [persona.rolePrompt, ORCHESTRATOR_GUIDE].filter(Boolean).join("\n\n"),
      allowedTools: [...new Set([...persona.allowedTools.filter((t) => !isForbidden(t)), ...MCP_TOOLS, "Read", "Glob", "Grep"])],
      options: { permissionMode: "default", mcpConfigPath, ...(resume ? { resume } : {}) },
    });
    const env: Record<string, string> = { NO_COLOR: "1" };
    for (const k of ENV_ALLOWLIST) if (process.env[k] !== undefined) env[k] = process.env[k]!;

    let staleSession = false;
    let spawnFailed = false;
    let sawResult = false;
    const tools = new Map<string, ChatMessage>();
    const guard = (fn: () => void) => {
      try {
        fn();
      } catch (e) {
        this.deps.log.error(e);
      }
    };

    const child = spawn(bin, args, { cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    turn.child = child;
    const exit = new Promise<number | null>((resolve) => {
      child.on("error", (e) => {
        spawnFailed = true;
        guard(() => this.addMessage(chatId, "system", `failed to start claude CLI: ${e.message}`));
      });
      child.on("close", (code) => resolve(code));
    });

    createInterface({ input: child.stdout! }).on("line", (line) =>
      guard(() => {
        for (const ev of adapter.parseLine(line)) {
          const p = (ev.payload ?? {}) as Record<string, unknown>;
          if (ev.sessionId) {
            db.update(chats).set({ sessionId: ev.sessionId, updatedAt: now() }).where(eq(chats.id, chatId)).run();
          }
          if (ev.type === "assistant_text" && typeof p.text === "string") {
            this.addMessage(chatId, "assistant", p.text);
          } else if (ev.type === "tool_use") {
            const m = this.addMessage(chatId, "tool", String(p.name), { toolUseId: p.id, input: p.input });
            tools.set(String(p.id), m);
          } else if (ev.type === "tool_result") {
            const m = tools.get(String(p.toolUseId));
            if (m) {
              m.meta = { ...(m.meta as object), content: p.content, isError: p.isError };
              this.setMeta(m, m.meta);
            }
          } else if (ev.type === "stderr") {
            this.addMessage(chatId, "system", String(p.text));
          } else if (ev.type === "result") {
            sawResult = true;
            if (ev.final?.isError) {
              const err = typeof p.result === "string" && p.result ? p.result : String(p.subtype ?? "error");
              if (resume && /No conversation found with session ID/i.test(err)) {
                staleSession = true;
                this.addMessage(chatId, "system", "Previous session expired; starting a new one (earlier context is lost).");
              }
              else this.addMessage(chatId, "system", `error: ${err}`);
            }
          }
        }
      }),
    );
    createInterface({ input: child.stderr! }).on("line", (line) => guard(() => this.addMessage(chatId, "system", line)));

    const code = await exit;
    if (staleSession) return true;
    if (turn.stopped) this.addMessage(chatId, "system", "Turn cancelled");
    else if (!spawnFailed && !sawResult) this.addMessage(chatId, "system", `claude exited with code ${code} without a result`);
    return false;
  }
}

function killGroup(pid: number, sig: NodeJS.Signals) {
  try {
    process.kill(-pid, sig);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
  }
}
