import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createService } from "../src/projects/service.ts";
import { makeApp } from "./helpers.ts";

const FAKE_GH = fileURLToPath(new URL("./fixtures/fake-gh.sh", import.meta.url));
const apps: Array<{ close(): Promise<unknown> }> = [];
afterEach(async () => {
  delete process.env.FAKE_GH_EXIT;
  while (apps.length) await apps.pop()!.close();
});

async function setup(overrides: Record<string, string> = {}) {
  const { app, login } = await makeApp(overrides);
  apps.push(app);
  const headers = { cookie: await login() };
  const create = (payload: object) => app.inject({ method: "POST", url: "/api/projects", headers, payload });
  return { app, headers, create, dir: app.config.DATA_DIR };
}

describe("projects api", () => {
  it("requires auth", async () => {
    const { app } = await setup();
    expect((await app.inject({ method: "GET", url: "/api/projects" })).statusCode).toBe(401);
  });

  it("rejects unauthenticated encoded, double-slash and POST variants", async () => {
    const { app } = await setup();
    for (const [method, url] of [["GET", "/%61pi/projects"], ["GET", "//api/projects"], ["POST", "/%61pi/projects"]] as const) {
      const res = await app.inject({ method, url, payload: method === "POST" ? { name: "x" } : undefined });
      expect([method, url, res.statusCode]).toEqual([method, url, 401]);
    }
  });

  it("concurrent creates of the same name: one 201, one 409, repo survives", async () => {
    const { create, dir } = await setup();
    const codes = (await Promise.all([create({ name: "Race" }), create({ name: "Race" })])).map((r) => r.statusCode);
    expect(codes.sort()).toEqual([201, 409]);
    expect(existsSync(join(dir, "repos", "race", ".git"))).toBe(true);
  });

  it("creates a local git repo without github", async () => {
    const { create, dir } = await setup();
    const res = await create({ name: "My App", description: "hello" });
    expect(res.statusCode).toBe(201);
    const p = res.json();
    expect(p.slug).toBe("my-app");
    expect(p.githubUrl).toBeNull();
    const repo = join(dir, "repos", "my-app");
    expect(p.repoPath).toBe(repo);
    expect(execFileSync("git", ["rev-list", "--count", "HEAD"], { cwd: repo }).toString().trim()).toBe("1");
    expect(execFileSync("git", ["branch", "--show-current"], { cwd: repo }).toString().trim()).toBe("main");
  });

  it("creates a github remote via gh", async () => {
    const log = join((await setup()).dir, "gh.log");
    process.env.FAKE_GH_LOG = log;
    const { create } = await setup({ GITHUB_ENABLED: "true", GH_BIN: FAKE_GH });
    const res = await create({ name: "Remote One" });
    expect(res.statusCode).toBe(201);
    expect(res.json().githubUrl).toBe("https://github.com/test-owner/remote-one");
    expect(readFileSync(log, "utf8")).toMatch(
      /^repo create remote-one --private --source .*remote-one --remote origin --push$/m,
    );
  });

  it("returns 502 and cleans up when gh fails", async () => {
    process.env.FAKE_GH_LOG = join((await setup()).dir, "gh.log");
    process.env.FAKE_GH_EXIT = "1";
    const { create, dir } = await setup({ GITHUB_ENABLED: "true", GH_BIN: FAKE_GH });
    const res = await create({ name: "Broken" });
    expect(res.statusCode).toBe(502);
    expect(res.json().error).toBe("github_failed");
    expect(existsSync(join(dir, "repos", "broken"))).toBe(false);
  });

  it("leaves no row after gh failure", async () => {
    process.env.FAKE_GH_LOG = join((await setup()).dir, "gh.log");
    process.env.FAKE_GH_EXIT = "1";
    const { create, app, headers } = await setup({ GITHUB_ENABLED: "true", GH_BIN: FAKE_GH });
    await create({ name: "Broken" });
    const list = await app.inject({ method: "GET", url: "/api/projects", headers });
    expect(list.json()).toEqual([]);
  });

  it("rejects duplicates, invalid input and pre-existing folders", async () => {
    const { create } = await setup();
    expect((await create({ name: "Dup" })).statusCode).toBe(201);
    const dup = await create({ name: "Dup" });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toEqual({ error: "slug_taken" });
    expect((await create({ name: "dup!" })).json().slug).toBe("dup-2");
    const bad = await create({ name: "" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe("invalid");
  });

  it("skips folders that exist without a row, and gives non-ascii names distinct slugs", async () => {
    const { create, dir } = await setup();
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "repos", "taken"), { recursive: true });
    expect((await create({ name: "Taken" })).json().slug).toBe("taken-2");
    expect((await create({ name: "日本語" })).json().slug).toBe("project");
    expect((await create({ name: "Проект" })).json().slug).toBe("project-2");
  });

  it("lists by updatedAt desc, patches keep slug, deletes keep files", async () => {
    const { app, headers, create } = await setup();
    const a = (await create({ name: "Alpha" })).json();
    await new Promise((r) => setTimeout(r, 5));
    const b = (await create({ name: "Beta" })).json();
    let list = (await app.inject({ method: "GET", url: "/api/projects", headers })).json();
    expect(list.map((p: { id: string }) => p.id)).toEqual([b.id, a.id]);

    await new Promise((r) => setTimeout(r, 5));
    const patched = await app.inject({ method: "PATCH", url: `/api/projects/${a.id}`, headers, payload: { name: "Alpha Renamed" } });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().slug).toBe("alpha");
    expect(patched.json().repoPath).toBe(a.repoPath);
    expect(patched.json().updatedAt > a.updatedAt).toBe(true);
    list = (await app.inject({ method: "GET", url: "/api/projects", headers })).json();
    expect(list[0].id).toBe(a.id);

    const bad = await app.inject({ method: "PATCH", url: `/api/projects/${a.id}`, headers, payload: { name: "" } });
    expect(bad.statusCode).toBe(400);

    const del = await app.inject({ method: "DELETE", url: `/api/projects/${a.id}`, headers });
    expect(del.statusCode).toBe(200);
    expect(del.json().deleted).toBe(true);
    expect(existsSync(a.repoPath)).toBe(true);
    expect((await app.inject({ method: "GET", url: `/api/projects/${a.id}`, headers })).statusCode).toBe(404);
  });

  it("404s on unknown ids", async () => {
    const { app, headers } = await setup();
    const id = "00000000-0000-4000-8000-000000000000";
    for (const method of ["GET", "PATCH", "DELETE"] as const) {
      const res = await app.inject({ method, url: `/api/projects/${id}`, headers, payload: method === "PATCH" ? {} : undefined });
      expect(res.statusCode).toBe(404);
    }
  });

  it("scaffolded create is one commit with README, SPEC.md and a node .gitignore", async () => {
    const { app, dir } = await setup();
    const p = await createService(app.db, app.config).create({ name: "Scaf", description: "d" }, { spec: "# Spec\n", stack: "Node + React" });
    const repo = join(dir, "repos", "scaf");
    const git = (...a: string[]) => execFileSync("git", a, { cwd: repo }).toString().trim();
    expect(p.spec).toBe("# Spec\n");
    expect(git("rev-list", "--count", "HEAD")).toBe("1");
    expect(git("ls-tree", "--name-only", "HEAD").split("\n")).toEqual([".gitignore", "README.md", "SPEC.md"]);
    expect(git("show", "HEAD:.gitignore")).toContain("node_modules/");
    expect(git("status", "--porcelain")).toBe("");
  });

  it("gh failure with a scaffold leaves no folder and no row", async () => {
    process.env.FAKE_GH_LOG = join((await setup()).dir, "gh.log");
    process.env.FAKE_GH_EXIT = "1";
    const { app, dir } = await setup({ GITHUB_ENABLED: "true", GH_BIN: FAKE_GH });
    await expect(createService(app.db, app.config).create({ name: "Nope" }, { spec: "# s", stack: "go" })).rejects.toThrow();
    expect(existsSync(join(dir, "repos", "nope"))).toBe(false);
    expect(createService(app.db, app.config).list()).toEqual([]);
  });
});
