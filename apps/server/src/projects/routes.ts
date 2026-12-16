import type { FastifyInstance } from "fastify";
import { createService, GithubError, InvalidError, SlugTakenError } from "./service.ts";

export async function projectRoutes(app: FastifyInstance) {
  const svc = createService(app.db, app.config);
  const notFound = { error: "not_found" };

  app.get("/api/projects", async () => svc.list());

  app.post("/api/projects", async (req, reply) => {
    try {
      return reply.code(201).send(await svc.create(req.body));
    } catch (e) {
      if (e instanceof InvalidError) return reply.code(400).send({ error: "invalid", issues: e.issues });
      if (e instanceof SlugTakenError) return reply.code(409).send({ error: "slug_taken" });
      if (e instanceof GithubError) return reply.code(502).send({ error: "github_failed", detail: e.message });
      throw e;
    }
  });

  app.get<{ Params: { id: string } }>("/api/projects/:id", async (req, reply) =>
    svc.get(req.params.id) ?? reply.code(404).send(notFound));

  app.patch<{ Params: { id: string } }>("/api/projects/:id", async (req, reply) => {
    try {
      return svc.update(req.params.id, req.body) ?? reply.code(404).send(notFound);
    } catch (e) {
      if (e instanceof InvalidError) return reply.code(400).send({ error: "invalid", issues: e.issues });
      throw e;
    }
  });

  app.delete<{ Params: { id: string } }>("/api/projects/:id", async (req, reply) => {
    const p = svc.remove(req.params.id);
    if (!p) return reply.code(404).send(notFound);
    return { deleted: true, repoPath: p.repoPath, githubUrl: p.githubUrl, note: "Local repo and GitHub repo were kept" };
  });
}
