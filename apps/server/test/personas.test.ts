import { afterEach, describe, expect, it } from "vitest";
import { agentRuns, projects } from "../src/db/schema.ts";
import { makeApp } from "./helpers.ts";

const apps: Array<{ close(): Promise<unknown> }> = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
});

async function setup(dir?: string) {
  const { app, login } = await makeApp({}, dir);
  apps.push(app);
  const headers = { cookie: await login() };
  const list = async () => (await app.inject({ method: "GET", url: "/api/personas", headers })).json() as Array<Record<string, any>>;
  const create = (payload: object) => app.inject({ method: "POST", url: "/api/personas", headers, payload });
  return { app, headers, list, create };
}

const base = { name: "X", rolePrompt: "p", backend: "claude", model: "sonnet" };

describe("personas api", () => {
  it("requires auth", async () => {
    const { app } = await setup();
    expect((await app.inject({ method: "GET", url: "/api/personas" })).statusCode).toBe(401);
  });

  it("seeds five personas once, even across boots", async () => {
    const first = await setup();
    expect((await first.list()).length).toBe(5);
    const dir = first.app.config.DATA_DIR;
    await first.app.close();
    apps.pop();
    const second = await setup(dir);
    const all = await second.list();
    expect(all.length).toBe(5);
    expect(all.filter((p) => p.isOrchestrator).map((p) => p.name)).toEqual(["Orchestrator"]);
  });

  it("creates with defaults, reads, updates and deletes", async () => {
    const { app, headers, create } = await setup();
    const res = await create(base);
    expect(res.statusCode).toBe(201);
    const p = res.json();
    expect(p).toMatchObject({ allowedTools: [], maxParallel: 1, isOrchestrator: false });
    expect((await app.inject({ method: "GET", url: `/api/personas/${p.id}`, headers })).json().name).toBe("X");
    const up = await app.inject({ method: "PATCH", url: `/api/personas/${p.id}`, headers, payload: { model: "opus", allowedTools: ["Read", "Bash(git:*)"], maxParallel: 5 } });
    expect(up.json()).toMatchObject({ model: "opus", allowedTools: ["Read", "Bash(git:*)"], maxParallel: 5 });
    expect((await app.inject({ method: "DELETE", url: `/api/personas/${p.id}`, headers })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: `/api/personas/${p.id}`, headers })).statusCode).toBe(404);
  });

  it("rejects duplicates and invalid input", async () => {
    const { create } = await setup();
    expect((await create(base)).statusCode).toBe(201);
    const dup = await create(base);
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toEqual({ error: "name_taken" });
    for (const bad of [{ model: "-x" }, { model: "a b" }, { maxParallel: 0 }, { maxParallel: 17 }]) {
      expect((await create({ ...base, name: "Y", ...bad })).statusCode).toBe(400);
    }
  });

  it("patch conflicts on name and 404s unknown ids", async () => {
    const { app, headers, list } = await setup();
    const [a, b] = await list();
    const res = await app.inject({ method: "PATCH", url: `/api/personas/${a.id}`, headers, payload: { name: b.name } });
    expect(res.statusCode).toBe(409);
    const id = "00000000-0000-4000-8000-000000000000";
    expect((await app.inject({ method: "PATCH", url: `/api/personas/${id}`, headers, payload: {} })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/api/personas/${id}`, headers })).statusCode).toBe(404);
  });

  it("keeps a single orchestrator", async () => {
    const { app, headers, list, create } = await setup();
    const p = (await create({ ...base, isOrchestrator: true })).json();
    let all = await list();
    expect(all.filter((x) => x.isOrchestrator).map((x) => x.id)).toEqual([p.id]);
    const other = all.find((x) => x.name === "Coder")!;
    await app.inject({ method: "PATCH", url: `/api/personas/${other.id}`, headers, payload: { isOrchestrator: true } });
    all = await list();
    expect(all.filter((x) => x.isOrchestrator).map((x) => x.id)).toEqual([other.id]);
  });

  it("refuses to delete a persona with an active run", async () => {
    const { app, headers, list } = await setup();
    const coder = (await list()).find((x) => x.name === "Coder")!;
    const now = new Date().toISOString();
    app.db.insert(projects).values({ id: "p1", name: "P", slug: "p", repoPath: "/x", createdAt: now, updatedAt: now }).run();
    app.db.insert(agentRuns).values({ id: "r1", projectId: "p1", personaId: coder.id, backend: "claude", model: "sonnet", task: "t", status: "running", createdAt: now }).run();
    const res = await app.inject({ method: "DELETE", url: `/api/personas/${coder.id}`, headers });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: "persona_in_use" });
  });
});
