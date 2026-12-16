import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Approval } from "@agenthub/shared";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { agentRuns, mcpCalls, projects } from "../src/db/schema.ts";
import { updateSettings } from "../src/settings/service.ts";
import { makeRunApp } from "./helpers.ts";

const apps: Array<{ close(): Promise<unknown> }> = [];
const clients: Client[] = [];
afterEach(async () => {
  while (clients.length) await clients.pop()!.close().catch(() => {});
  while (apps.length) await apps.pop()!.close();
});

const CHAT = "chat-1";
const git = (cwd: string, ...args: string[]) =>
  spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).stdout.trim();

async function setup() {
  const { app, login } = await makeRunApp();
  apps.push(app);
  const headers = { cookie: await login() };
  const project = (await app.inject({ method: "POST", url: "/api/projects", headers, payload: { name: "Proj" } })).json() as {
    id: string;
    repoPath: string;
  };
  await app.listen({ port: 0, host: "127.0.0.1" });
  const url = new URL(`http://127.0.0.1:${(app.server.address() as { port: number }).port}/mcp`);
  const connect = async (token = app.mcpTokens.issue({ chatId: CHAT, projectId: project.id })) => {
    const client = new Client({ name: "t", version: "0" });
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    clients.push(client);
    return client;
  };
  const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
    const r = (await c.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ text: string }> };
    return { isError: !!r.isError, text: r.content[0]!.text };
  };
  const wait = async (runId: string) => {
    for (;;) {
      const r = app.runs.get(runId)!;
      if (!["queued", "running"].includes(r.status)) return r;
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  return { app, headers, project, url, connect, call, wait };
}

describe("mcp", () => {
  it("rejects missing, unknown, revoked and expired tokens", async () => {
    const { app, url, project } = await setup();
    const post = (auth?: string) =>
      fetch(url, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) }, body: "{}" });
    for (const auth of [undefined, "Bearer deadbeef"]) {
      const res = await post(auth);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
    }
    const t = app.mcpTokens.issue({ chatId: CHAT, projectId: project.id });
    app.mcpTokens.revoke(t);
    expect((await post(`Bearer ${t}`)).status).toBe(401);
    const t2 = app.mcpTokens.issue({ chatId: CHAT, projectId: null });
    const base = Date.now();
    app.mcpTokens.now = () => base + 2 * 60 * 60 * 1000 + 1;
    expect((await post(`Bearer ${t2}`)).status).toBe(401);
  });

  it("lists exactly the ten tools and list_projects works", async () => {
    const { connect, call, project } = await setup();
    const c = await connect();
    const names = (await c.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(
      ["cancel_agent", "create_project", "get_agent_output", "get_agent_status", "get_approval", "get_project", "list_projects", "merge_result", "spawn_agent", "write_spec"],
    );
    const r = await call(c, "list_projects");
    expect(JSON.parse(r.text).map((p: { id: string }) => p.id)).toEqual([project.id]);
    const gp = await call(c, "get_project");
    expect(JSON.parse(gp.text).id).toBe(project.id);
  });

  it("get_approval: a project chat reads only its own approvals, the global chat any, unknown is not_found", async () => {
    const { app, connect, call } = await setup();
    const mine = app.approvals.createProjectRequest({ name: "Mine", description: "" }, CHAT);
    const other = app.approvals.createProjectRequest({ name: "Theirs", description: "" }, "chat-2");
    const c = await connect();
    expect(JSON.parse((await call(c, "get_approval", { approvalId: mine.id })).text)).toMatchObject({ id: mine.id, status: "pending" });
    const denied = await call(c, "get_approval", { approvalId: other.id });
    expect(denied.isError).toBe(true);
    expect(denied.text).toContain("forbidden");
    const missing = await call(c, "get_approval", { approvalId: "nope" });
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain("not_found");

    const g = await connect(app.mcpTokens.issue({ chatId: "global-1", projectId: null }));
    expect(JSON.parse((await call(g, "get_approval", { approvalId: other.id })).text).id).toBe(other.id);
  });

  it("spawn_agent by persona name sets origin, respects caps; status, output, cancel", async () => {
    const { app, connect, call, wait, project } = await setup();
    updateSettings(app.db, { globalMaxParallel: 1 });
    const c = await connect();
    const a = await call(c, "spawn_agent", { projectId: project.id, persona: "Coder", task: "sleep:5" });
    const ra = JSON.parse(a.text);
    expect(app.db.select().from(agentRuns).where(eq(agentRuns.id, ra.runId)).get()!.originChatId).toBe(CHAT);
    const b = JSON.parse((await call(c, "spawn_agent", { projectId: project.id, persona: "coder", task: "ok" })).text);
    expect(b.status).toBe("queued");
    expect(b.queuePosition).toBeGreaterThanOrEqual(1); // the first run may still be "queued" while its worktree is made

    expect(JSON.parse((await call(c, "get_agent_status", { runId: ra.runId })).text).runId).toBe(ra.runId);
    expect((await call(c, "cancel_agent", { runId: ra.runId })).isError).toBe(false);
    await wait(ra.runId);
    expect(app.runs.get(ra.runId)!.status).toBe("cancelled");
    await wait(b.runId);
    const out = JSON.parse((await call(c, "get_agent_output", { runId: b.runId })).text);
    expect(out.status).toBe("succeeded");
    expect(out.events.length).toBeGreaterThan(0);

    const bad = await call(c, "spawn_agent", { projectId: project.id, persona: "Nobody", task: "ok" });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain("persona_not_found");
    expect(app.runs.list({ projectId: project.id }).length).toBe(2);
  });

  it("gated tools only create pending approvals; approving needs the cookie; every call is audited", async () => {
    const { app, connect, call, wait, project, headers } = await setup();
    const c = await connect();
    const run = JSON.parse((await call(c, "spawn_agent", { projectId: project.id, persona: "Coder", task: "write:m.txt" })).text);
    await wait(run.runId);

    // prompt-injection stand-in: whatever the agent printed, merge_result only files a pending approval
    const m = JSON.parse((await call(c, "merge_result", { runId: run.runId })).text);
    expect(m.status).toBe("pending_approval");
    expect(app.approvals.get(m.approvalId)!.status).toBe("pending");
    expect(existsSync(join(project.repoPath, "m.txt"))).toBe(false);
    const before = git(project.repoPath, "rev-parse", "HEAD");

    const cp = JSON.parse((await call(c, "create_project", { name: "Other", description: "d" })).text);
    expect(cp.status).toBe("pending_approval");
    expect(app.db.select().from(projects).all().map((p) => p.name)).toEqual(["Proj"]);

    expect(git(project.repoPath, "rev-parse", "HEAD")).toBe(before);
    const res = await app.inject({ method: "POST", url: `/api/approvals/${m.approvalId}/approve`, headers });
    expect((res.json() as Approval).status).toBe("executed");
    expect(existsSync(join(project.repoPath, "m.txt"))).toBe(true);

    const failed = await call(c, "spawn_agent", { projectId: project.id, persona: "Coder", task: "error" });
    await wait(JSON.parse(failed.text).runId);
    const nm = await call(c, "merge_result", { runId: JSON.parse(failed.text).runId });
    expect(nm.isError).toBe(true);
    expect(nm.text).toContain("run_not_mergeable");

    const rows = app.db.select().from(mcpCalls).all();
    expect(rows.every((r) => r.chatId === CHAT)).toBe(true);
    expect(rows.map((r) => r.tool)).toEqual(["spawn_agent", "merge_result", "create_project", "spawn_agent", "merge_result"]);
    expect(rows.map((r) => r.ok)).toEqual([true, true, true, true, false]);
    expect(app.db.select().from(agentRuns).all().length).toBe(2);
  });
});
