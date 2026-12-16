import type { FastifyInstance } from "fastify";
import { createPersona, deletePersona, getPersona, InvalidError, listPersonas, NameTakenError, PersonaInUseError, updatePersona } from "./service.ts";

export async function personaRoutes(app: FastifyInstance) {
  const notFound = { error: "not_found" };

  app.setErrorHandler((e, _req, reply) => {
    if (e instanceof InvalidError) return reply.code(400).send({ error: "invalid", issues: e.issues });
    if (e instanceof NameTakenError) return reply.code(409).send({ error: "name_taken" });
    if (e instanceof PersonaInUseError) return reply.code(409).send({ error: "persona_in_use" });
    return reply.send(e);
  });

  app.get("/api/personas", async () => listPersonas(app.db));

  app.post("/api/personas", async (req, reply) => {
    const p = createPersona(app.db, req.body);
    app.onCapsChanged();
    return reply.code(201).send(p);
  });

  app.get<{ Params: { id: string } }>("/api/personas/:id", async (req, reply) =>
    getPersona(app.db, req.params.id) ?? reply.code(404).send(notFound));

  app.patch<{ Params: { id: string } }>("/api/personas/:id", async (req, reply) => {
    const p = updatePersona(app.db, req.params.id, req.body);
    if (!p) return reply.code(404).send(notFound);
    app.onCapsChanged();
    return p;
  });

  app.delete<{ Params: { id: string } }>("/api/personas/:id", async (req, reply) => {
    if (!deletePersona(app.db, req.params.id)) return reply.code(404).send(notFound);
    app.onCapsChanged();
    return reply.code(204).send();
  });
}
