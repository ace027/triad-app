import { ApprovalStatus } from "@agenthub/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApprovalError } from "./service.ts";

const ListQuery = z.object({ status: ApprovalStatus.optional(), chatId: z.string().min(1).optional() });

export async function approvalRoutes(app: FastifyInstance) {
  app.setErrorHandler((e, _req, reply) => {
    if (e instanceof ApprovalError) return reply.code(e.statusCode).send({ error: e.code, issues: e.issues });
    return reply.send(e);
  });

  app.get("/api/approvals", async (req, reply) => {
    const q = ListQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "invalid", issues: q.error.issues });
    return app.approvals.list(q.data);
  });

  app.get<{ Params: { id: string } }>("/api/approvals/:id", async (req, reply) =>
    app.approvals.get(req.params.id) ?? reply.code(404).send({ error: "not_found" }));

  app.post<{ Params: { id: string } }>("/api/approvals/:id/approve", async (req) =>
    app.approvals.decide(req.params.id, "approve"));

  app.post<{ Params: { id: string } }>("/api/approvals/:id/reject", async (req) =>
    app.approvals.decide(req.params.id, "reject"));
}
