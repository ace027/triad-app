import { RunStatus } from "@agenthub/shared";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { projects } from "../db/schema.ts";
import { ApprovalError } from "../approvals/service.ts";
import { RunError } from "./manager.ts";
import { currentBranch, diffForBranch } from "./worktree.ts";
import { registerStream } from "./stream.ts";

const EventsQuery = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});
const ListQuery = z.object({
  status: RunStatus.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  before: z.string().optional(),
});

export async function runRoutes(app: FastifyInstance) {
  const notFound = { error: "not_found" };

  app.setErrorHandler((e, _req, reply) => {
    if (e instanceof RunError) return reply.code(e.statusCode).send({ error: e.code, issues: e.issues });
    if (e instanceof ApprovalError) return reply.code(e.statusCode).send({ error: e.code });
    return reply.send(e);
  });

  const parse = <T extends z.ZodTypeAny>(schema: T, v: unknown): z.infer<T> => {
    const r = schema.safeParse(v);
    if (!r.success) throw new RunError(400, "invalid", r.error.issues);
    return r.data;
  };

  app.post<{ Params: { id: string } }>("/api/projects/:id/runs", async (req, reply) =>
    reply.code(201).send(app.runs.start(req.params.id, req.body)));

  app.get<{ Params: { id: string } }>("/api/projects/:id/runs", async (req, reply) => {
    if (!app.db.select({ id: projects.id }).from(projects).where(eq(projects.id, req.params.id)).get()) return reply.code(404).send(notFound);
    return app.runs.list({ ...parse(ListQuery, req.query), projectId: req.params.id });
  });

  app.get("/api/runs", async (req) => app.runs.list(parse(ListQuery, req.query)));

  app.get<{ Params: { id: string } }>("/api/runs/:id", async (req, reply) => {
    const run = app.runs.get(req.params.id);
    if (!run) return reply.code(404).send(notFound);
    return { ...run, queuePosition: app.runs.queuePosition(run.id) };
  });

  app.get<{ Params: { id: string } }>("/api/runs/:id/diff", async (req, reply) => {
    const run = app.runs.get(req.params.id);
    if (!run?.branch || !run.worktreePath) return reply.code(404).send(notFound);
    const project = app.db.select().from(projects).where(eq(projects.id, run.projectId)).get();
    if (!project) return reply.code(404).send(notFound);
    // shortcut: base is the repo's current branch, not stored per run; store it if the repo HEAD can move.
    const base = await currentBranch(app.config, project.repoPath);
    const d = await diffForBranch(app.config, project.repoPath, base, run.branch);
    return { branch: run.branch, base, ...d };
  });

  app.post<{ Params: { id: string } }>("/api/runs/:id/merge-request", async (req, reply) =>
    reply.code(201).send(await app.approvals.createMergeRequest(req.params.id, null)));

  app.get<{ Params: { id: string } }>("/api/runs/:id/events", async (req, reply) => {
    if (!app.runs.get(req.params.id)) return reply.code(404).send(notFound);
    const q = parse(EventsQuery, req.query);
    return app.runs.events(req.params.id, q.since, q.limit);
  });

  app.post<{ Params: { id: string } }>("/api/runs/:id/cancel", async (req) =>
    app.runs.cancel(req.params.id));

  registerStream(app);
}
