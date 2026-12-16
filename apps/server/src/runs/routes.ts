import { RunStatus } from "@agenthub/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { RunError } from "./manager.ts";
import { registerStream } from "./stream.ts";

const EventsQuery = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});
const ListQuery = z.object({ status: RunStatus.optional() });

export async function runRoutes(app: FastifyInstance) {
  const notFound = { error: "not_found" };

  app.setErrorHandler((e, _req, reply) => {
    if (e instanceof RunError) return reply.code(e.statusCode).send({ error: e.code, issues: e.issues });
    return reply.send(e);
  });

  const parse = <T extends z.ZodTypeAny>(schema: T, v: unknown): z.infer<T> => {
    const r = schema.safeParse(v);
    if (!r.success) throw new RunError(400, "invalid", r.error.issues);
    return r.data;
  };

  app.post<{ Params: { id: string } }>("/api/projects/:id/runs", async (req, reply) =>
    reply.code(201).send(app.runs.start(req.params.id, req.body)));

  app.get<{ Params: { id: string } }>("/api/projects/:id/runs", async (req) =>
    app.runs.list({ projectId: req.params.id, limit: 50 }));

  app.get("/api/runs", async (req) => app.runs.list({ status: parse(ListQuery, req.query).status }));

  app.get<{ Params: { id: string } }>("/api/runs/:id", async (req, reply) =>
    app.runs.get(req.params.id) ?? reply.code(404).send(notFound));

  app.get<{ Params: { id: string } }>("/api/runs/:id/events", async (req, reply) => {
    if (!app.runs.get(req.params.id)) return reply.code(404).send(notFound);
    const q = parse(EventsQuery, req.query);
    return app.runs.events(req.params.id, q.since, q.limit);
  });

  app.post<{ Params: { id: string } }>("/api/runs/:id/cancel", async (req) =>
    app.runs.cancel(req.params.id));

  registerStream(app);
}
