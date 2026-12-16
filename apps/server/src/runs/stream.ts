import { TERMINAL_STATUSES, type RunEvent, type StreamMessage } from "@agenthub/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

const PAGE = 500;
const Query = z.object({ since: z.coerce.number().int().min(0).default(0) });

// shortcut: no backpressure handling on slow sockets; add a bufferedAmount check if clients lag.
export function registerStream(app: FastifyInstance) {
  app.get<{ Params: { id: string } }>("/api/runs/:id/stream", { websocket: true }, (socket, req) => {
    const id = req.params.id;
    const q = Query.safeParse(req.query);
    if (!q.success) return socket.close(4400, "invalid");
    if (!app.runs.get(id)) return socket.close(4404, "not_found");

    const send = (m: StreamMessage) => socket.send(JSON.stringify(m));
    let last = q.data.since;
    let replaying = true;
    const buffered: StreamMessage[] = [];
    let closed = false;

    const deliver = (m: StreamMessage) => {
      if (closed) return;
      if (m.kind === "event") {
        if (m.event.seq <= last) return;
        last = m.event.seq;
      }
      send(m);
      if (m.kind === "status" && TERMINAL_STATUSES.includes(m.run.status)) {
        closed = true;
        socket.close(1000);
      }
    };

    // Subscribe first and buffer, then replay from the DB, then flush the buffer: no gap, no duplicates.
    const unsubscribe = app.runs.subscribe(id, (m) => (replaying ? buffered.push(m) : deliver(m)));
    socket.on("close", () => {
      closed = true;
      unsubscribe();
    });

    const run = app.runs.get(id)!;
    send({ kind: "status", run });
    let page: RunEvent[];
    do {
      page = app.runs.events(id, last, PAGE);
      for (const event of page) deliver({ kind: "event", event });
    } while (page.length === PAGE);
    replaying = false;
    for (const m of buffered) deliver(m);
    if (!closed && TERMINAL_STATUSES.includes(app.runs.get(id)!.status)) {
      closed = true;
      socket.close(1000);
    }
  });
}
