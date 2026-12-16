import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentRun, RunEvent } from "@agenthub/shared";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { agentRuns, personas, projects } from "../src/db/schema.ts";
import { makeRunApp } from "./helpers.ts";

const apps: Array<{ close(): Promise<unknown> }> = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const git = (cwd: string, ...args: string[]) =>
  spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).stdout.trim();

async function setup(dir?: string) {
  const { app, login } = await makeRunApp({}, dir);
  apps.push(app);
  const headers = { cookie: await login() };
  const project = dir
    ? app.db.select().from(projects).get()!
    : ((await app.inject({ method: "POST", url: "/api/projects", headers, payload: { name: "Proj" } })).json() as {
        id: string;
        slug: string;
        repoPath: string;
      });
  const persona = (name: string) => app.db.select().from(personas).where(eq(personas.name, name)).get()!;
  const patch = (url: string, payload: object) => app.inject({ method: "PATCH", url, headers, payload });
  const start = async (task: string, personaId: string) => {
    const res = await app.inject({ method: "POST", url: `/api/projects/${project.id}/runs`, headers, payload: { task, personaId } });
    return { res, run: res.json() as AgentRun };
  };
  const get = async (id: string) => (await app.inject({ method: "GET", url: `/api/runs/${id}`, headers })).json() as AgentRun & { queuePosition: number | null };
  const waitFor = async (id: string, pred: (r: AgentRun) => boolean, ms = 10000) => {
    const end = Date.now() + ms;
    for (;;) {
      const r = await get(id);
      if (pred(r)) return r;
      if (Date.now() > end) throw new Error(`timeout, status ${r.status}`);
      await sleep(20);
    }
  };
  const done = (id: string) => waitFor(id, (r) => !["queued", "running"].includes(r.status));
  /** Polls until every run is terminal; returns the max number running at once, overall and per persona. */
  const watch = async (ids: string[]) => {
    let max = 0;
    const perPersona = new Map<string, number>();
    for (;;) {
      const runs = ids.map((id) => app.runs.get(id)!);
      const running = runs.filter((r) => r.status === "running");
      max = Math.max(max, running.length);
      const counts = new Map<string, number>();
      for (const r of running) counts.set(r.personaId!, (counts.get(r.personaId!) ?? 0) + 1);
      for (const [k, v] of counts) perPersona.set(k, Math.max(perPersona.get(k) ?? 0, v));
      if (runs.every((r) => !["queued", "running"].includes(r.status))) return { max, perPersona };
      await sleep(10);
    }
  };
  return { app, login, headers, project, persona, patch, start, get, done, waitFor, watch };
}

describe("scheduler", () => {
  it("global cap: 5 runs with cap 2 never exceed 2 running and all succeed", async () => {
    const { patch, persona, start, watch, done } = await setup();
    await patch("/api/settings", { globalMaxParallel: 2 });
    await patch(`/api/personas/${persona("Coder").id}`, { maxParallel: 5 });
    const runs = [];
    for (let i = 0; i < 5; i++) runs.push((await start("sleep:0.3", persona("Coder").id)).run);
    const { max } = await watch(runs.map((r) => r.id));
    expect(max).toBeLessThanOrEqual(2);
    expect(max).toBe(2);
    for (const r of runs) expect((await done(r.id)).status).toBe("succeeded");
  });

  it("persona cap 1 serialises its runs while another persona runs meanwhile", async () => {
    const { patch, persona, start, watch, get, done } = await setup();
    await patch("/api/settings", { globalMaxParallel: 4 });
    await patch(`/api/personas/${persona("Coder").id}`, { maxParallel: 1 });
    const coders = [];
    for (let i = 0; i < 3; i++) coders.push((await start("sleep:0.3", persona("Coder").id)).run);
    const reviewer = (await start("sleep:0.3", persona("Reviewer").id)).run;
    const ids = [...coders.map((r) => r.id), reviewer.id];
    const { perPersona } = await watch(ids);
    expect(perPersona.get(persona("Coder").id)).toBe(1);
    const rev = await done(reviewer.id);
    const lastCoder = await get(coders[2]!.id);
    expect(rev.startedAt! < lastCoder.startedAt!).toBe(true);
    for (const id of ids) expect((await done(id)).status).toBe("succeeded");
  });

  it("5 concurrent runs get distinct worktrees and branches", async () => {
    const { patch, persona, start, watch, done } = await setup();
    await patch("/api/settings", { globalMaxParallel: 8 });
    await patch(`/api/personas/${persona("Coder").id}`, { maxParallel: 8 });
    const runs = [];
    for (let i = 0; i < 5; i++) runs.push((await start("sleep:0.3", persona("Coder").id)).run);
    const { max } = await watch(runs.map((r) => r.id));
    expect(max).toBeGreaterThan(1);
    const ends = await Promise.all(runs.map((r) => done(r.id)));
    expect(new Set(ends.map((r) => r.worktreePath)).size).toBe(5);
    expect(new Set(ends.map((r) => r.branch)).size).toBe(5);
    for (const r of ends) {
      expect(existsSync(r.worktreePath!)).toBe(true);
      expect(r.branch).toBe(`agent/${r.id.slice(0, 8)}`);
    }
  });

  it("a write run commits to its branch, the diff shows it and main is unchanged", async () => {
    const { headers, app, project, persona, start, done } = await setup();
    const before = git(project.repoPath, "rev-parse", "main");
    const { run } = await start("write:out.txt", persona("Coder").id);
    const end = await done(run.id);
    expect(end.status).toBe("succeeded");
    expect(git(project.repoPath, "log", "--format=%s", `main..${end.branch}`)).toMatch(/^agent run [0-9a-f]{8}: write:out\.txt$/);
    expect(git(project.repoPath, "show", `${end.branch}:out.txt`)).toBe("written by fake claude");
    expect(git(project.repoPath, "rev-parse", "main")).toBe(before);
    expect(git(project.repoPath, "ls-tree", "-r", "--name-only", "main")).not.toContain("out.txt");
    const res = await app.inject({ method: "GET", url: `/api/runs/${run.id}/diff`, headers });
    expect(res.statusCode).toBe(200);
    const d = res.json() as { branch: string; base: string; stat: string; patch: string; truncated: boolean };
    expect(d).toMatchObject({ branch: end.branch, base: "main", truncated: false });
    expect(d).not.toHaveProperty("worktreePath");
    expect(d.stat).toContain("out.txt");
    expect(d.patch).toContain("+written by fake claude");
  });

  it("a run in the worktree runs with cwd there, and a run without changes makes no commit", async () => {
    const { app, project, persona, start, done } = await setup();
    const out = join(app.config.DATA_DIR, "pwd.out");
    const end = await done((await start(`pwd:${out}`, persona("Coder").id)).run.id);
    expect(readFileSync(out, "utf8").trim()).toBe(end.worktreePath);
    expect(git(project.repoPath, "log", "--format=%s", `main..${end.branch}`)).toBe("");
  });

  it("diff is 404 for an unknown run and for a run without a branch", async () => {
    const { app, headers, project, persona } = await setup();
    expect((await app.inject({ method: "GET", url: "/api/runs/nope/diff", headers })).statusCode).toBe(404);
    const id = "22222222-2222-4222-8222-222222222222";
    app.db.insert(agentRuns).values({
      id, projectId: project.id, personaId: persona("Coder").id, backend: "claude", model: "m", task: "t",
      status: "failed", createdAt: new Date().toISOString(),
    }).run();
    expect((await app.inject({ method: "GET", url: `/api/runs/${id}/diff`, headers })).statusCode).toBe(404);
  });

  it("raising the cap starts waiting queued runs; queue position is reported", async () => {
    const { patch, persona, start, get, done, waitFor, app, headers } = await setup();
    await patch("/api/settings", { globalMaxParallel: 1 });
    const first = (await start("sleep:5", persona("Coder").id)).run;
    await waitFor(first.id, (r) => r.status === "running");
    const second = (await start("ok", persona("Coder").id)).run;
    await sleep(100);
    expect(await get(second.id)).toMatchObject({ status: "queued", queuePosition: 1 });
    await patch("/api/settings", { globalMaxParallel: 2 });
    expect((await done(second.id)).status).toBe("succeeded");
    expect((await get(first.id)).status).toBe("running");
    await app.inject({ method: "POST", url: `/api/runs/${first.id}/cancel`, headers });
    await done(first.id);
  });

  it("lowering the cap keeps running runs and holds new starts", async () => {
    const { patch, persona, start, get, done, waitFor, app, headers } = await setup();
    const first = (await start("sleep:5", persona("Coder").id)).run;
    await waitFor(first.id, (r) => r.status === "running");
    await patch("/api/settings", { globalMaxParallel: 1 });
    const second = (await start("ok", persona("Coder").id)).run;
    await sleep(150);
    expect((await get(first.id)).status).toBe("running");
    expect((await get(second.id)).status).toBe("queued");
    await app.inject({ method: "POST", url: `/api/runs/${first.id}/cancel`, headers });
    await done(first.id);
    expect((await done(second.id)).status).toBe("succeeded");
  });

  it("reconcile keeps queued runs, interrupts running ones, and starts the queue after a rebuild", async () => {
    const first = await setup();
    const dir = first.app.config.DATA_DIR;
    const base = { projectId: first.project.id, personaId: first.persona("Coder").id, backend: "claude" as const, model: "sonnet", task: "ok" };
    first.app.db.insert(agentRuns).values({ ...base, id: "33333333-3333-4333-8333-333333333333", status: "running", createdAt: "2026-01-01T00:00:00.000Z" }).run();
    first.app.db.insert(agentRuns).values({ ...base, id: "44444444-4444-4444-8444-444444444444", status: "queued", createdAt: "2026-01-01T00:00:01.000Z" }).run();
    await first.app.close();
    apps.pop();
    const second = await setup(dir);
    expect((await second.get("33333333-3333-4333-8333-333333333333")).status).toBe("interrupted");
    expect((await second.done("44444444-4444-4444-8444-444444444444")).status).toBe("succeeded");
  });

  it("orchestrator persona is 400 and unknown persona is 404", async () => {
    const { app, start } = await setup();
    const orch = await start("ok", app.db.select().from(personas).where(eq(personas.isOrchestrator, true)).get()!.id);
    expect(orch.res.statusCode).toBe(400);
    expect(orch.res.json()).toMatchObject({ error: "orchestrator_persona" });
    const unknown = await start("ok", "00000000-0000-4000-8000-000000000000");
    expect(unknown.res.statusCode).toBe(404);
    expect(unknown.res.json()).toMatchObject({ error: "persona_not_found" });
  });

  it("worktree creation failure fails the run with a stderr event and frees the slot", async () => {
    const { app, headers, persona, start, done } = await setup();
    writeFileSync(join(app.config.DATA_DIR, "worktrees"), "not a dir");
    const { run } = await start("ok", persona("Coder").id);
    expect((await done(run.id)).status).toBe("failed");
    const evs = (await app.inject({ method: "GET", url: `/api/runs/${run.id}/events`, headers })).json() as RunEvent[];
    expect(evs.some((e) => e.type === "stderr" && /worktree/.test((e.payload as { text: string }).text))).toBe(true);
  });
});
