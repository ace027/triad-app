import type { ChatMessage, ChatStreamMessage } from "@agenthub/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

const PAGE = 500;
const Query = z.object({ since: z.coerce.number().int().min(0).default(0) });

// shortcut: no backpressure handling on slow sockets; add a bufferedAmount check if clients lag.
export function registerChatStream(app: FastifyInstance) {
  app.get<{ Params: { id: string } }>("/api/chats/:id/stream", { websocket: true }, (socket, req) => {
    const id = req.params.id;
    const q = Query.safeParse(req.query);
    if (!q.success) return socket.close(4400, "invalid");
    if (!app.chats.get(id)) return socket.close(4404, "not_found");

    const send = (m: ChatStreamMessage) => socket.send(JSON.stringify(m));
    send({ kind: "turn", active: app.chats.isActive(id) });
    // Replay and subscribe in one synchronous step, so no message falls between them.
    // A tool message re-sent with its result keeps its seq; clients replace by seq.
    let last = q.data.since;
    let page: ChatMessage[];
    do {
      page = app.chats.messages(id, last, PAGE);
      for (const message of page) send({ kind: "message", message });
      if (page.length) last = page[page.length - 1]!.seq;
    } while (page.length === PAGE);
    const unsubscribe = app.chats.subscribe(id, send);
    socket.on("close", unsubscribe);
  });
}
