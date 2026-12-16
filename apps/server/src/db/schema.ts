import { index, integer, primaryKey, uniqueIndex, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description").notNull().default(""),
  repoPath: text("repo_path").notNull(),
  githubUrl: text("github_url"),
  spec: text("spec"),
  status: text("status", { enum: ["active", "archived"] }).notNull().default("active"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const agentRuns = sqliteTable(
  "agent_runs",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull().references(() => projects.id),
    personaId: text("persona_id"),
    backend: text("backend", { enum: ["claude", "codex"] }).notNull(),
    model: text("model").notNull(),
    task: text("task").notNull(),
    status: text("status", {
      enum: ["queued", "running", "succeeded", "failed", "cancelled", "interrupted"],
    }).notNull(),
    pid: integer("pid"),
    sessionId: text("session_id"),
    branch: text("branch"),
    worktreePath: text("worktree_path"),
    exitCode: integer("exit_code"),
    summary: text("summary"),
    originChatId: text("origin_chat_id"),
    createdAt: text("created_at").notNull(),
    startedAt: text("started_at"),
    endedAt: text("ended_at"),
  },
  (t) => [index("agent_runs_project_created_idx").on(t.projectId, t.createdAt), index("agent_runs_status_idx").on(t.status)],
);

export const runEvents = sqliteTable(
  "run_events",
  {
    runId: text("run_id").notNull().references(() => agentRuns.id),
    seq: integer("seq").notNull(),
    ts: text("ts").notNull(),
    type: text("type").notNull(),
    payload: text("payload").notNull(),
  },
  (t) => [primaryKey({ columns: [t.runId, t.seq] })],
);

export const personas = sqliteTable("personas", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  rolePrompt: text("role_prompt").notNull(),
  backend: text("backend", { enum: ["claude", "codex"] }).notNull(),
  model: text("model").notNull(),
  allowedTools: text("allowed_tools").notNull().default("[]"),
  maxParallel: integer("max_parallel").notNull().default(1),
  isOrchestrator: integer("is_orchestrator", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const chats = sqliteTable("chats", {
  id: text("id").primaryKey(),
  projectId: text("project_id").unique().references(() => projects.id),
  sessionId: text("session_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const chatMessages = sqliteTable(
  "chat_messages",
  {
    id: text("id").primaryKey(),
    chatId: text("chat_id").notNull().references(() => chats.id),
    seq: integer("seq").notNull(),
    role: text("role", { enum: ["user", "assistant", "tool", "system"] }).notNull(),
    content: text("content").notNull(),
    meta: text("meta"),
    ts: text("ts").notNull(),
  },
  (t) => [uniqueIndex("chat_messages_chat_seq_idx").on(t.chatId, t.seq)],
);

export const approvals = sqliteTable("approvals", {
  id: text("id").primaryKey(),
  kind: text("kind", { enum: ["create_project", "merge_result"] }).notNull(),
  chatId: text("chat_id"),
  payload: text("payload").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected", "expired", "executed", "failed"] }).notNull(),
  result: text("result"),
  createdAt: text("created_at").notNull(),
  decidedAt: text("decided_at"),
});

export const mcpCalls = sqliteTable("mcp_calls", {
  id: text("id").primaryKey(),
  chatId: text("chat_id").notNull(),
  tool: text("tool").notNull(),
  args: text("args").notNull(),
  ok: integer("ok", { mode: "boolean" }).notNull(),
  error: text("error"),
  ts: text("ts").notNull(),
});
