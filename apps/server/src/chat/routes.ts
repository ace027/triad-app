import { SendMessageInput } from "@agenthub/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ChatError } from "./manager.ts";
import { registerChatStream } from "./stream.ts";

const MessagesQuery = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});

export async function chatRoutes(app: FastifyInstance) {
  app.setErrorHandler((e, _req, reply) => {
    if (e instanceof ChatError) return reply.code(e.statusCode).send({ error: e.code });
    return reply.send(e);
  });

  app.get("/api/chats/global", async () => app.chats.getGlobal());

  app.get<{ Params: { id: string } }>("/api/projects/:id/chat", async (req) => app.chats.getForProject(req.params.id));

  app.get<{ Params: { id: string } }>("/api/chats/:id/messages", async (req, reply) => {
    if (!app.chats.get(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const q = MessagesQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "invalid", issues: q.error.issues });
    return app.chats.messages(req.params.id, q.data.since, q.data.limit);
  });

  app.post<{ Params: { id: string } }>("/api/chats/:id/messages", async (req, reply) => {
    const body = SendMessageInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid", issues: body.error.issues });
    return reply.code(202).send({ message: app.chats.send(req.params.id, body.data.content) });
  });

  app.post<{ Params: { id: string } }>("/api/chats/:id/cancel", async (req, reply) => {
    if (!app.chats.get(req.params.id)) return reply.code(404).send({ error: "not_found" });
    app.chats.cancel(req.params.id);
    return reply.code(204).send();
  });

  registerChatStream(app);
}
