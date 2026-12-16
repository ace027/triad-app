import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentRun, RunEvent, StreamMessage } from "@agenthub/shared";
import { afterEach, describe, expect, it } from "vitest";
import { agentRuns } from "../src/db/schema.ts";
import { makeRunApp } from "./helpers.ts";

const apps: Array<{ close(): Promise<unknown> }> = [];
afterEach(async () => {
  delete process.env.GH_TOKEN;
  while (apps.length) await apps.pop()!.close();
});

async function setup(extraEnv: Record<string, string> = {}) {
  const { app, login } = await makeRunApp(extraEnv);
  apps.push(app);
  const headers = { cookie: await login() };
  const created = await app.inject({ method: "POST", url: "/api/projects", headers, payload: { name: "Proj" } });
  const project = created.json() as { id: string };
  const start = async (task: string) => {
    const res = await app.inject({ method: "POST", url: `/api/projects/${project.id}/runs`, headers, payload: { task, model: "sonnet" } });
    return { res, run: res.json() as AgentRun };
  };
  const get = async (id: string) => (await app.inject({ method: "GET", url: `/api/runs/${id}`, headers })).json() as AgentRun;
  const events = async (id: string, q = "") =>
    (await app.inject({ method: "GET", url: `/api/runs/${id}/events${q}`, headers })).json() as RunEvent[];
  const waitFor = async (id: string, pred: (r: AgentRun) => boolean, ms = 8000) => {
    const end = Date.now() + ms;
    for (;;) {
      const r = await get(id);
      if (pred(r)) return r;
      if (Date.now() > end) throw new Error(`timeout, status ${r.status}`);
      await new Promise((r) => setTimeout(r, 25));
    }
  };
  const done = (id: string) => waitFor(id, (r) => !["queued", "running"].includes(r.status));
  return { app, login, headers, project, start, get, events, done, waitFor };
}

describe("run engine", () => {
  it("requires auth", async () => {
    const { app, project } = await setup();
    const res = await app.inject({ method: "POST", url: `/api/projects/${project.id}/runs`, payload: { task: "ok", model: "m" } });
    expect(res.statusCode).toBe(401);
  });

  it("validates input and unknown project", async () => {
    const { app, headers, project } = await setup();
    const bad = await app.inject({ method: "POST", url: `/api/projects/${project.id}/runs`, headers, payload: { task: "" } });
    expect(bad.statusCode).toBe(400);
    const missing = await app.inject({
      method: "POST", url: "/api/projects/00000000-0000-4000-8000-000000000000/runs", headers, payload: { task: "ok", model: "m" },
    });
    expect(missing.statusCode).toBe(404);
  });

  it("ok run succeeds with contiguous seq, JSONL log, sessionId and summary", async () => {
    const { app, start, done, events } = await setup();
    const { res, run } = await start("ok");
    expect(res.statusCode).toBe(201);
    const end = await done(run.id);
    expect(end.status).toBe("succeeded");
    expect(end.sessionId).toBe("sess-1");
    expect(end.summary).toBe("Created a.txt");
    expect(end.exitCode).toBe(0);
    const evs = await events(run.id);
    expect(evs.map((e) => e.seq)).toEqual(evs.map((_, i) => i + 1));
    expect(evs.at(-1)).toMatchObject({ type: "status", payload: { status: "succeeded" } });
    const lines = readFileSync(join(app.config.DATA_DIR, "runs", `${run.id}.jsonl`), "utf8").trimEnd().split("\n");
    expect(lines).toHaveLength(5);
  });

  it("lists runs by project and status", async () => {
    const { app, headers, project, start, done } = await setup();
    const { run } = await start("ok");
    await done(run.id);
    const byProject = await app.inject({ method: "GET", url: `/api/projects/${project.id}/runs`, headers });
    expect((byProject.json() as AgentRun[]).map((r) => r.id)).toEqual([run.id]);
    const byStatus = await app.inject({ method: "GET", url: "/api/runs?status=succeeded", headers });
    expect((byStatus.json() as AgentRun[]).map((r) => r.id)).toEqual([run.id]);
    expect((await app.inject({ method: "GET", url: "/api/runs?status=bogus", headers })).statusCode).toBe(400);
  });

  it("error run fails with exit code 1", async () => {
    const { start, done } = await setup();
    const end = await done((await start("error")).run.id);
    expect(end).toMatchObject({ status: "failed", exitCode: 1, summary: "boom" });
  });

  it("stderr is stored as events", async () => {
    const { start, done, events } = await setup();
    const { run } = await start("stderr");
    expect((await done(run.id)).exitCode).toBe(2);
    const evs = await events(run.id);
    expect(evs.find((e) => e.type === "stderr")?.payload).toEqual({ text: "something went wrong" });
  });

  it("second start while running is 409", async () => {
    const { app, headers, start, done } = await setup();
    const { run } = await start("hang");
    const second = await start("ok");
    expect(second.res.statusCode).toBe(409);
    expect(second.res.json()).toMatchObject({ error: "run_active" });
    await app.inject({ method: "POST", url: `/api/runs/${run.id}/cancel`, headers });
    await done(run.id);
  });

  it("cancel kills a SIGTERM-ignoring process group within grace", async () => {
    const { app, headers, start, done, waitFor } = await setup();
    const { run } = await start("hang");
    const running = await waitFor(run.id, (r) => r.pid !== null);
    const t0 = Date.now();
    const res = await app.inject({ method: "POST", url: `/api/runs/${run.id}/cancel`, headers });
    expect(res.statusCode).toBe(200);
    const end = await done(run.id);
    expect(end.status).toBe("cancelled");
    expect(Date.now() - t0).toBeLessThan(300 + 2000);
    // the group is gone, or only zombies awaiting an init that does not reap (some containers)
    const alive = spawnSync("ps", ["-o", "stat=", "-g", String(running.pid)]).stdout.toString().split("\n").filter((l) => l.trim() && !l.startsWith("Z"));
    expect(alive).toEqual([]);
    // cancel after the end returns the run unchanged
    const again = await app.inject({ method: "POST", url: `/api/runs/${run.id}/cancel`, headers });
    expect(again.json()).toMatchObject({ id: run.id, status: "cancelled" });
    expect((await app.inject({ method: "POST", url: "/api/runs/nope/cancel", headers })).statusCode).toBe(404);
  });

  it("missing CLI binary fails with a stderr event", async () => {
    const { start, done, events } = await setup({ CLAUDE_BIN: "/nonexistent/claude" });
    const { run } = await start("ok");
    const end = await done(run.id);
    expect(end.status).toBe("failed");
    expect((await events(run.id)).some((e) => e.type === "stderr" && /ENOENT/.test((e.payload as any).text))).toBe(true);
  });

  it("unwritable runs dir fails the run without crashing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "agenthub-"));
    writeFileSync(join(dir, "runs"), "not a dir");
    const { start, done } = await setup({ DATA_DIR: dir });
    const { run } = await start("ok");
    const end = await done(run.id);
    expect(end.status).toBe("failed");
    expect(end.summary).toMatch(/internal error/);
  });

  it("child env excludes secrets", async () => {
    process.env.GH_TOKEN = "ghp_secret";
    const { app, start, done } = await setup();
    const out = join(app.config.DATA_DIR, "env.out");
    await done((await start(`env:${out}`)).run.id);
    const env = readFileSync(out, "utf8");
    expect(env).toMatch(/^PATH=/m);
    for (const k of ["SESSION_SECRET", "AUTH_PASSWORD_HASH", "GH_TOKEN"]) expect(env).not.toContain(k);
  });

  it("events?since returns only later seq", async () => {
    const { start, done, events } = await setup();
    const { run } = await start("ok");
    await done(run.id);
    const evs = await events(run.id, "?since=3");
    expect(evs.length).toBeGreaterThan(0);
    expect(evs.every((e) => e.seq > 3)).toBe(true);
    expect(evs[0]!.seq).toBe(4);
    expect(await events(run.id, "?since=0&limit=2")).toHaveLength(2);
  });

  it("websocket mid-run delivers every seq once, in order, then terminal status", async () => {
    const { app, headers, start, events } = await setup();
    await app.ready();
    const { run } = await start("ok");
    await new Promise((r) => setTimeout(r, 120));
    const msgs: StreamMessage[] = [];
    const ws = await app.injectWS(`/api/runs/${run.id}/stream?since=0`, { headers }, {
      onInit: (w) => w.on("message", (d: Buffer) => msgs.push(JSON.parse(d.toString()))),
    });
    const code = await new Promise<number>((r) => ws.on("close", r));
    expect(code).toBe(1000);
    const seqs = msgs.flatMap((m) => (m.kind === "event" ? [m.event.seq] : []));
    const all = await events(run.id);
    expect(seqs).toEqual(all.map((e) => e.seq));
    expect(msgs[0]!.kind).toBe("status");
    const last = msgs.at(-1)!;
    expect(last.kind === "status" && last.run.status).toBe("succeeded");
  });

  it("websocket unknown run closes 4404; no cookie is rejected", async () => {
    const { app, headers } = await setup();
    await app.ready();
    const ws = await app.injectWS("/api/runs/00000000-0000-4000-8000-000000000000/stream", { headers });
    expect(await new Promise<number>((r) => ws.on("close", r))).toBe(4404);
    await expect(app.injectWS("/api/runs/x/stream")).rejects.toThrow();
  });

  it("reconcile marks live rows interrupted at boot", async () => {
    const first = await setup();
    const dir = first.app.config.DATA_DIR;
    const id = "11111111-1111-4111-8111-111111111111";
    first.app.db.insert(agentRuns).values({
      id, projectId: first.project.id, backend: "claude", model: "m", task: "t", status: "running", createdAt: new Date().toISOString(),
    }).run();
    await first.app.close();
    apps.pop();
    const { app, login } = await makeRunApp({}, dir);
    apps.push(app);
    const res = await app.inject({ method: "GET", url: `/api/runs/${id}`, headers: { cookie: await login() } });
    expect(res.json()).toMatchObject({ status: "interrupted" });
    expect(existsSync(dir)).toBe(true);
  });
});
