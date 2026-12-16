import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AgentRun, Approval, ChatMessage } from "@agenthub/shared";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { projects } from "../src/db/schema.ts";
import { commitSpec } from "../src/projects/git.ts";
import { makeRunApp } from "./helpers.ts";

const FAKE_GH = fileURLToPath(new URL("./fixtures/fake-gh.sh", import.meta.url));
const apps: Array<{ close(): Promise<unknown> }> = [];
const clients: Client[] = [];
afterEach(async () => {
  delete process.env.FAKE_GH_EXIT;
  while (clients.length) await clients.pop()!.close().catch(() => {});
  while (apps.length) await apps.pop()!.close();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const git = (cwd: string, ...args: string[]) =>
  spawnSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" }).stdout.trim();

async function setup(github: boolean) {
  const ghLog = join(mkdtempSync(join(tmpdir(), "newproject-")), "gh.log");
  process.env.FAKE_GH_LOG = ghLog;
  const { app, login } = await makeRunApp(github ? { GITHUB_ENABLED: "true", GH_BIN: FAKE_GH } : {});
  apps.push(app);
  const headers = { cookie: await login() };
  await app.listen({ port: 0, host: "127.0.0.1" });
  const url = new URL(`http://127.0.0.1:${(app.server.address() as { port: number }).port}/mcp`);
  const global = (await app.inject({ method: "GET", url: "/api/chats/global", headers })).json() as { id: string };
  const connect = async (chatId: string, projectId: string | null = null) => {
    const client = new Client({ name: "t", version: "0" });
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${app.mcpTokens.issue({ chatId, projectId })}` } } }));
    clients.push(client);
    return client;
  };
  const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
    const r = (await c.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ text: string }> };
    return { isError: !!r.isError, text: r.content[0]!.text };
  };
  const decide = async (id: string, what: "approve" | "reject") =>
    (await app.inject({ method: "POST", url: `/api/approvals/${id}/${what}`, headers })).json() as Approval;
  const idle = async (chatId: string) => {
    for (let i = 0; i < 500 && app.chats.isActive(chatId); i++) await sleep(20);
    expect(app.chats.isActive(chatId)).toBe(false);
  };
  const reposDir = join(app.config.DATA_DIR, "repos");
  return { app, headers, global, connect, call, decide, idle, ghLog, reposDir };
}

const proposal = {
  name: "New Proj",
  description: "from chat",
  stack: "node",
  spec: "# New Proj\n\nSecret spec body.\n",
  firstTasks: [{ persona: "Coder", task: "ok" }, { persona: "Coder", task: "write:a.txt" }],
};

describe("new project from chat", () => {
  it("create_project: pending, approve scaffolds atomically, orchestrator dispatches first tasks", async () => {
    const { app, headers, global, connect, call, decide, idle, ghLog, reposDir } = await setup(true);
    const c = await connect(global.id);
    const r = JSON.parse((await call(c, "create_project", proposal)).text);
    expect(r.status).toBe("pending_approval");
    const pending = app.approvals.get(r.approvalId)!;
    expect(pending).toMatchObject({ kind: "create_project", status: "pending", payload: { slug: "new-proj", visibility: "private", stack: "node" } });
    expect(existsSync(join(reposDir, "new-proj"))).toBe(false);

    const done = await decide(r.approvalId, "approve");
    expect(done.status).toBe("executed");
    const result = done.result as { projectId: string; slug: string; githubUrl: string; firstTasks: unknown[] };
    expect(result).toMatchObject({ slug: "new-proj", githubUrl: "https://github.com/test-owner/new-proj", firstTasks: proposal.firstTasks });
    const repo = join(reposDir, "new-proj");
    expect(git(repo, "rev-list", "--count", "HEAD")).toBe("1");
    expect(git(repo, "ls-tree", "--name-only", "HEAD").split("\n")).toEqual([".gitignore", "README.md", "SPEC.md"]);
    expect(readFileSync(ghLog, "utf8")).toMatch(/^repo create new-proj --private /m);
    expect(app.db.select().from(projects).where(eq(projects.id, result.projectId)).get()!.spec).toBe(proposal.spec);

    // the chat gets a system note and an auto-continue turn that carries only the approval id
    await idle(global.id);
    for (let i = 0; i < 500 && !(await messages()).some((m) => m.role === "assistant"); i++) await sleep(20);
    await idle(global.id);
    async function messages() {
      return (await app.inject({ method: "GET", url: `/api/chats/${global.id}/messages`, headers })).json() as ChatMessage[];
    }
    const msgs = await messages();
    expect(msgs.find((m) => m.role === "system")!.content).toBe("Approval create_project executed");
    const cont = msgs.find((m) => m.role === "assistant")!.content;
    expect(cont).toContain(`[Approval ${r.approvalId} (create_project) is now executed. Call get_approval for details.]`);
    expect(cont).not.toContain("Secret spec body");
    expect(cont).not.toContain("github.com");

    // the orchestrator reads the result by id and spawns each first task
    const got = JSON.parse((await call(c, "get_approval", { approvalId: r.approvalId })).text) as Approval;
    const tasks = (got.result as { firstTasks: Array<{ persona: string; task: string }> }).firstTasks;
    expect(tasks).toHaveLength(2);
    for (const t of tasks) {
      expect((await call(c, "spawn_agent", { projectId: result.projectId, ...t })).isError).toBe(false);
    }
    const runs = (await app.inject({ method: "GET", url: `/api/projects/${result.projectId}/runs`, headers })).json() as AgentRun[];
    expect(runs).toHaveLength(2);
    for (const run of runs) for (let i = 0; i < 500 && ["queued", "running"].includes(app.runs.get(run.id)!.status); i++) await sleep(20);
  });

  it("an unknown persona in firstTasks fails only that spawn_agent", async () => {
    const { app, global, connect, call, decide, idle } = await setup(false);
    const c = await connect(global.id);
    const r = JSON.parse((await call(c, "create_project", { ...proposal, firstTasks: [{ persona: "Nobody", task: "ok" }, { persona: "Coder", task: "ok" }] })).text);
    const done = await decide(r.approvalId, "approve");
    const { projectId, firstTasks } = done.result as { projectId: string; firstTasks: Array<{ persona: string; task: string }> };
    const outcomes = [];
    for (const t of firstTasks) outcomes.push(await call(c, "spawn_agent", { projectId, ...t }));
    expect(outcomes.map((o) => o.isError)).toEqual([true, false]);
    expect(outcomes[0]!.text).toContain("persona_not_found");
    expect(app.runs.list({ projectId })).toHaveLength(1);
    await idle(global.id);
    for (let i = 0; i < 500 && ["queued", "running"].includes(app.runs.list({ projectId })[0]!.status); i++) await sleep(20);
  });

  it("gh failure fails the approval and leaves no folder, row or runs", async () => {
    const { app, global, connect, call, decide, idle, reposDir } = await setup(true);
    const c = await connect(global.id);
    const r = JSON.parse((await call(c, "create_project", proposal)).text);
    process.env.FAKE_GH_EXIT = "1";
    const done = await decide(r.approvalId, "approve");
    expect(done.status).toBe("failed");
    expect(done.result).toMatchObject({ error: "github_error" });
    expect(existsSync(join(reposDir, "new-proj"))).toBe(false);
    expect(app.db.select().from(projects).all()).toEqual([]);
    expect(app.runs.list({})).toEqual([]);
    await idle(global.id);
  });

  it("a failed gh create attempts remote cleanup, and a leftover repos dir is refused at request time", async () => {
    const { app, global, connect, call, decide, idle, ghLog, reposDir } = await setup(true);
    const c = await connect(global.id);
    const r = JSON.parse((await call(c, "create_project", proposal)).text);
    process.env.FAKE_GH_EXIT = "1";
    expect((await decide(r.approvalId, "approve")).status).toBe("failed");
    expect(readFileSync(ghLog, "utf8")).toMatch(/^repo delete new-proj --yes$/m);
    mkdirSync(join(reposDir, "left-over"), { recursive: true });
    expect(() => app.approvals.createProjectRequest({ name: "Left Over" }, null)).toThrow("slug_taken");
    await idle(global.id);
  });

  it("commitSpec refuses filter config and non-main HEAD, replaces a SPEC.md symlink, reports pushError", async () => {
    const mk = () => {
      const dir = mkdtempSync(join(tmpdir(), "spec-"));
      spawnSync("git", ["init", "-q", "-b", "main", dir]);
      git(dir, "commit", "-q", "--allow-empty", "-m", "i");
      return dir;
    };
    const opts = { gitBin: "git", push: false };

    const f = mk();
    git(f, "config", "filter.x.clean", "cat");
    expect(await commitSpec(f, "# s\n", opts)).toEqual({ committed: false, reason: "unsafe_repo_config" });

    const b = mk();
    git(b, "checkout", "-q", "-b", "other");
    expect(await commitSpec(b, "# s\n", opts)).toEqual({ committed: false, reason: "base_changed" });

    const s = mk();
    const outside = join(mkdtempSync(join(tmpdir(), "spec-out-")), "target.md");
    writeFileSync(outside, "untouched");
    symlinkSync(outside, join(s, "SPEC.md"));
    git(s, "add", "SPEC.md");
    git(s, "commit", "-q", "-m", "link");
    expect(await commitSpec(s, "# s\n", opts)).toEqual({ committed: true });
    expect(readFileSync(outside, "utf8")).toBe("untouched");
    expect(lstatSync(join(s, "SPEC.md")).isSymbolicLink()).toBe(false);
    expect(git(s, "show", "HEAD:SPEC.md")).toBe("# s");

    const p = mk(); // no origin remote, so the push fails
    const out = await commitSpec(p, "# p\n", { gitBin: "git", push: true });
    expect(out).toMatchObject({ committed: true });
    expect((out as { pushError?: string }).pushError).toBeTruthy();
  });

  it("reject creates nothing; a duplicate slug is refused at request time", async () => {
    const { app, global, connect, call, decide, idle, reposDir } = await setup(false);
    const c = await connect(global.id);
    const r = JSON.parse((await call(c, "create_project", proposal)).text);
    expect((await decide(r.approvalId, "reject")).status).toBe("rejected");
    expect(existsSync(join(reposDir, "new-proj"))).toBe(false);
    expect(app.db.select().from(projects).all()).toEqual([]);

    const ok = JSON.parse((await call(c, "create_project", proposal)).text);
    expect((await decide(ok.approvalId, "approve")).status).toBe("executed");
    const dup = await call(c, "create_project", { ...proposal, name: "new proj!" });
    expect(dup.isError).toBe(true);
    expect(dup.text).toContain("slug_taken");
    expect(() => app.approvals.createProjectRequest({ name: "New Proj" }, null)).toThrow("slug_taken");
    await idle(global.id);
  });

  it("write_spec: approve commits SPEC.md on main, dirty tree fails, reject leaves the spec", async () => {
    const { app, headers, connect, call, decide } = await setup(false);
    const project = (await app.inject({ method: "POST", url: "/api/projects", headers, payload: { name: "Spec Me" } })).json() as { id: string; repoPath: string };
    const other = (await app.inject({ method: "POST", url: "/api/projects", headers, payload: { name: "Other" } })).json() as { id: string };
    const specOf = () => app.db.select().from(projects).where(eq(projects.id, project.id)).get()!.spec;
    const c = await connect("chat-x", project.id);

    const w = JSON.parse((await call(c, "write_spec", { projectId: project.id, markdown: "# v1\n" })).text);
    expect(w.status).toBe("pending_approval");
    expect(specOf()).toBeNull();
    expect(existsSync(join(project.repoPath, "SPEC.md"))).toBe(false);
    const done = await decide(w.approvalId, "approve");
    expect(done).toMatchObject({ status: "executed", result: { projectId: project.id, committed: true } });
    expect(git(project.repoPath, "show", "HEAD:SPEC.md")).toBe("# v1");
    expect(git(project.repoPath, "rev-list", "--count", "HEAD")).toBe("2");
    expect(specOf()).toBe("# v1\n");

    const rej = JSON.parse((await call(c, "write_spec", { projectId: project.id, markdown: "# v2\n" })).text);
    expect((await decide(rej.approvalId, "reject")).status).toBe("rejected");
    expect(specOf()).toBe("# v1\n");

    writeFileSync(join(project.repoPath, "dirty.txt"), "x");
    const d = JSON.parse((await call(c, "write_spec", { projectId: project.id, markdown: "# v3\n" })).text);
    const failed = await decide(d.approvalId, "approve");
    expect(failed).toMatchObject({ status: "failed", result: { reason: "dirty_tree" } });
    expect(specOf()).toBe("# v1\n");

    // a project chat may only propose specs for its own project; unknown projects are 404
    expect((await call(c, "write_spec", { projectId: other.id, markdown: "x" })).text).toContain("wrong_project");
    const g = await connect("chat-g");
    expect((await call(g, "write_spec", { projectId: "nope", markdown: "x" })).text).toContain("project_not_found");
  });
});
