import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApprovalError } from "../approvals/service.ts";
import { mcpCalls, projects } from "../db/schema.ts";
import { RunError } from "../runs/manager.ts";

export interface ToolCtx {
  app: FastifyInstance;
  chatId: string;
  projectId: string | null;
}

const ok = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v) }] });
const fail = (text: string) => ({ isError: true as const, content: [{ type: "text" as const, text }] });

export function registerTools(server: McpServer, ctx: ToolCtx): void {
  const { app } = ctx;

  /** Registers a tool whose every call is audited in mcp_calls. */
  function tool<S extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: S,
    run: (a: z.infer<z.ZodObject<S>>) => Promise<unknown> | unknown,
  ) {
    // cast: the SDK's generic callback type cannot be satisfied by a generic wrapper
    const cb = async (args: unknown) => {
      let error: string | null = null;
      let result: ReturnType<typeof ok>;
      try {
        result = ok(await run(args as z.infer<z.ZodObject<S>>));
      } catch (e) {
        const known = e instanceof RunError || e instanceof ApprovalError;
        error = known ? `${e.code}: ${e.message}` : `internal: ${(e as Error).message}`;
        if (!known) app.log.error(e);
      }
      try {
        app.db
          .insert(mcpCalls)
          .values({
            id: randomUUID(),
            chatId: ctx.chatId,
            tool: name,
            args: JSON.stringify(args ?? null).slice(0, 4000),
            ok: error === null,
            error,
            ts: new Date().toISOString(),
          })
          .run();
      } catch (e) {
        app.log.error(e);
      }
      return error === null ? result! : fail(error);
    };
    server.registerTool(name, { description, inputSchema: shape }, cb as never);
  }

  const getProject = (id: string) => app.db.select().from(projects).where(eq(projects.id, id)).get();
  // A project-scoped chat may only touch its own project; the global chat is unrestricted.
  const scope = (projectId: string) => {
    if (ctx.projectId && projectId !== ctx.projectId) throw new RunError(403, "wrong_project");
  };
  const requireRun = (id: string) => {
    const run = app.runs.get(id);
    if (!run) throw new RunError(404, "not_found");
    scope(run.projectId);
    return run;
  };

  tool("list_projects", "List all projects.", {}, () =>
    app.db
      .select({ id: projects.id, name: projects.name, description: projects.description, status: projects.status })
      .from(projects)
      .all(),
  );

  tool(
    "get_project",
    "Get a project with its spec and recent runs. Defaults to the current project.",
    { projectId: z.string().optional() },
    ({ projectId }) => {
      const id = projectId ?? ctx.projectId;
      if (!id) throw new RunError(400, "project_required");
      scope(id);
      const p = getProject(id);
      if (!p) throw new RunError(404, "not_found");
      const recent = app.runs.list({ projectId: id, limit: 10 }).map((r) => ({
        id: r.id, task: r.task, status: r.status, branch: r.branch, summary: r.summary,
      }));
      return { id: p.id, name: p.name, description: p.description, status: p.status, spec: p.spec, recentRuns: recent };
    },
  );

  tool(
    "create_project",
    "Request creation of a new project with its spec, stack and first tasks. Needs the user's approval; returns a pending approval.",
    {
      name: z.string().min(1).max(100),
      description: z.string().max(2000).optional(),
      stack: z.string().max(80).optional(),
      spec: z.string().max(50000).optional(),
      firstTasks: z.array(z.object({ persona: z.string().min(1).max(100), task: z.string().min(1).max(20000) })).max(10).optional(),
    },
    (input) => {
      const a = app.approvals.createProjectRequest(input, ctx.chatId);
      return { status: "pending_approval", approvalId: a.id };
    },
  );

  tool(
    "write_spec",
    "Propose a new project spec (markdown, saved as SPEC.md). Needs the user's approval; returns a pending approval.",
    { projectId: z.string(), markdown: z.string().min(1).max(50000) },
    ({ projectId, markdown }) => {
      scope(projectId);
      const a = app.approvals.createSpecRequest({ projectId, markdown }, ctx.chatId);
      return { status: "pending_approval", approvalId: a.id };
    },
  );

  tool(
    "spawn_agent",
    "Start a worker agent run on a project. persona is a persona name or id.",
    { projectId: z.string(), persona: z.string(), task: z.string().min(1).max(20000), model: z.string().optional() },
    ({ projectId, persona, task, model }) => {
      scope(projectId);
      const run = app.runs.start(projectId, { task, personaId: persona, model }, { originChatId: ctx.chatId });
      return { runId: run.id, status: run.status, queuePosition: app.runs.queuePosition(run.id) };
    },
  );

  tool("get_agent_status", "Get the status of a run.", { runId: z.string() }, ({ runId }) => {
    const r = requireRun(runId);
    return {
      runId: r.id, status: r.status, task: r.task, branch: r.branch, summary: r.summary,
      queuePosition: app.runs.queuePosition(r.id),
    };
  });

  tool(
    "get_agent_output",
    "Get the last 50 text/result/stderr events of a run after sequence number `since`.",
    { runId: z.string(), since: z.number().int().min(0).optional() },
    ({ runId, since }) => {
      const r = requireRun(runId);
      const events = app.runs
        .events(runId, since ?? 0, 100000)
        .filter((e) => e.type === "assistant_text" || e.type === "result" || e.type === "stderr")
        .slice(-50)
        .map((e) => {
          const p = e.payload as { text?: unknown; result?: unknown; summary?: unknown } | null;
          const text = p?.text ?? p?.result ?? p?.summary;
          return { seq: e.seq, type: e.type, text: typeof text === "string" ? text : JSON.stringify(e.payload) };
        });
      return { status: r.status, summary: r.summary, events };
    },
  );

  tool("cancel_agent", "Cancel a run.", { runId: z.string() }, ({ runId }) => {
    requireRun(runId);
    const r = app.runs.cancel(runId);
    return { runId: r.id, status: r.status };
  });

  tool(
    "merge_result",
    "Request merging a succeeded run's branch. Needs the user's approval; returns a pending approval.",
    { runId: z.string() },
    async ({ runId }) => {
      requireRun(runId);
      const a = await app.approvals.createMergeRequest(runId, ctx.chatId);
      return { status: "pending_approval", approvalId: a.id };
    },
  );

  tool(
    "get_approval",
    "Get an approval (status and result) by id. A project chat can read only approvals filed from that chat.",
    { approvalId: z.string() },
    ({ approvalId }) => {
      const a = app.approvals.get(approvalId);
      if (!a) throw new ApprovalError(404, "not_found");
      if (ctx.projectId && a.chatId !== ctx.chatId) throw new ApprovalError(403, "forbidden");
      return a;
    },
  );
}
