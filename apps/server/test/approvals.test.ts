import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Approval, AgentRun } from "@agenthub/shared";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GithubError } from "../src/projects/service.ts";
import { mergeRunBranch } from "../src/approvals/merge.ts";
import { agentRuns, approvals, personas, projects } from "../src/db/schema.ts";
import { makeRunApp } from "./helpers.ts";

const apps: Array<{ close(): Promise<unknown> }> = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
});

const git = (cwd: string, ...args: string[]) =>
  spawnSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" }).stdout.trim();

async function setup() {
  const { app, login } = await makeRunApp();
  apps.push(app);
  const headers = { cookie: await login() };
  const project = (await app.inject({ method: "POST", url: "/api/projects", headers, payload: { name: "Proj" } })).json() as {
    id: string;
    repoPath: string;
  };
  const coder = app.db.select().from(personas).where(eq(personas.name, "Coder")).get()!;
  const post = (url: string, h = headers) => app.inject({ method: "POST", url, headers: h });
  /** Starts a run with the given task and waits for a terminal status. */
  const runTask = async (task: string) => {
    const res = await app.inject({ method: "POST", url: `/api/projects/${project.id}/runs`, headers, payload: { task, personaId: coder.id } });
    const id = (res.json() as AgentRun).id;
    for (;;) {
      const r = app.runs.get(id)!;
      if (!["queued", "running"].includes(r.status)) return r;
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  const mergeRequest = async (runId: string) => {
    const res = await post(`/api/runs/${runId}/merge-request`);
    return { res, approval: res.json() as Approval };
  };
  const decide = async (id: string, what: "approve" | "reject") => {
    const res = await post(`/api/approvals/${id}/${what}`);
    return { res, approval: res.json() as Approval };
  };
  const readyRun = async (file: string) => {
    const run = await runTask(`write:${file}`);
    expect(run.status).toBe("succeeded");
    return run;
  };
  return { app, headers, project, post, runTask, mergeRequest, decide, readyRun };
}

describe("approvals", () => {
  it("merge approval: pending, approve executes the merge and cleans up, second approve is 409", async () => {
    const { project, mergeRequest, decide, readyRun, post } = await setup();
    const run = await readyRun("a.txt");
    const { res, approval } = await mergeRequest(run.id);
    expect(res.statusCode).toBe(201);
    expect(approval.status).toBe("pending");
    expect(existsSync(join(project.repoPath, "a.txt"))).toBe(false);

    const d = await decide(approval.id, "approve");
    expect(d.res.statusCode).toBe(200);
    expect(d.approval.status).toBe("executed");
    expect((d.approval.result as { mergeSha: string }).mergeSha).toMatch(/^[0-9a-f]{40}$/);
    expect(existsSync(join(project.repoPath, "a.txt"))).toBe(true);
    expect(existsSync(run.worktreePath!)).toBe(false);
    expect(git(project.repoPath, "branch", "--list", run.branch!)).toBe("");

    expect((await post(`/api/approvals/${approval.id}/approve`)).statusCode).toBe(409);
    expect((await post(`/api/approvals/${approval.id}/reject`)).statusCode).toBe(409);
  });

  it("recover settles approvals left approved by an interrupted execution", async () => {
    const { app, project, mergeRequest, readyRun } = await setup();
    const run = await readyRun("a.txt");
    const { approval: unmerged } = await mergeRequest(run.id);
    app.db.update(approvals).set({ status: "approved" }).where(eq(approvals.id, unmerged.id)).run();
    const merged = await mergeRequest((await readyRun("b.txt")).id);
    const p = merged.approval.payload as { headSha: string };
    git(project.repoPath, "merge", "--no-edit", p.headSha);
    app.db.update(approvals).set({ status: "approved" }).where(eq(approvals.id, merged.approval.id)).run();

    await app.approvals.recover();
    const a = app.approvals.get(unmerged.id)!;
    expect([a.status, a.result]).toEqual(["failed", { error: "interrupted" }]);
    const b = app.approvals.get(merged.approval.id)!;
    expect([b.status, b.result]).toEqual(["executed", { recovered: true }]);
  });

  it("recover marks write_spec and create_project executed when the work already happened", async () => {
    const { app, project } = await setup();
    const spec = app.approvals.createSpecRequest({ projectId: project.id, markdown: "# Spec" }, null);
    const create = app.approvals.createProjectRequest({ name: "Recovered Thing" }, null);
    app.db.update(projects).set({ spec: "# Spec" }).where(eq(projects.id, project.id)).run();
    app.db.insert(projects).values({ id: "recovered-id", name: "Recovered Thing", slug: "recovered-thing", repoPath: project.repoPath + "-r", createdAt: "2026-01-01", updatedAt: "2026-01-01" }).run();
    for (const a of [spec, create]) app.db.update(approvals).set({ status: "approved" }).where(eq(approvals.id, a.id)).run();

    await app.approvals.recover();
    expect(app.approvals.get(spec.id)!.status).toBe("executed");
    const c = app.approvals.get(create.id)!;
    expect([c.status, (c.result as { projectId: string }).projectId]).toEqual(["executed", "recovered-id"]);
  });

  it("recover finishes write_spec as executed when only the repo has the spec (crash after commit)", async () => {
    const { app, project } = await setup();
    const spec = app.approvals.createSpecRequest({ projectId: project.id, markdown: "# Crash\n" }, null);
    writeFileSync(join(project.repoPath, "SPEC.md"), "# Crash\n");
    git(project.repoPath, "add", "SPEC.md");
    git(project.repoPath, "commit", "-m", "spec");
    app.db.update(approvals).set({ status: "approved" }).where(eq(approvals.id, spec.id)).run();

    await app.approvals.recover();
    expect(app.approvals.get(spec.id)!.status).toBe("executed");
    expect(app.db.select().from(projects).where(eq(projects.id, project.id)).get()!.spec).toBe("# Crash\n");
  });

  it("write_spec approval commits SPEC.md, updates projects.spec and reports committed", async () => {
    const { app, project, decide } = await setup();
    const before = git(project.repoPath, "rev-parse", "HEAD");
    const a = app.approvals.createSpecRequest({ projectId: project.id, markdown: "# New spec\n" }, null);
    const d = await decide(a.id, "approve");
    expect(d.approval.status).toBe("executed");
    expect((d.approval.result as { committed: boolean }).committed).toBe(true);
    expect(git(project.repoPath, "rev-parse", "HEAD")).not.toBe(before);
    expect(git(project.repoPath, "show", "HEAD:SPEC.md")).toBe("# New spec");
    expect(app.db.select().from(projects).where(eq(projects.id, project.id)).get()!.spec).toBe("# New spec\n");
  });

  it("write_spec on a dirty tree fails with the commit reason; unknown project is 404", async () => {
    const { app, project, decide } = await setup();
    expect(() => app.approvals.createSpecRequest({ projectId: "nope", markdown: "x" }, null)).toThrow(
      expect.objectContaining({ statusCode: 404, code: "project_not_found" }),
    );
    writeFileSync(join(project.repoPath, "scratch.txt"), "x");
    const a = app.approvals.createSpecRequest({ projectId: project.id, markdown: "# S\n" }, null);
    const d = await decide(a.id, "approve");
    expect([d.approval.status, d.approval.result]).toEqual(["failed", { reason: "dirty_tree" }]);
  });

  it("create_project maps a GithubError to github_error and carries firstTasks on success", async () => {
    const { app, decide } = await setup();
    // the service is private to ApprovalService; reach in to stub the GitHub failure
    const svc = (app.approvals as unknown as { d: { projects: { create: (...a: unknown[]) => Promise<unknown> } } }).d.projects;
    const spy = vi.spyOn(svc, "create").mockRejectedValueOnce(new GithubError("boom"));
    const bad = app.approvals.createProjectRequest({ name: "Gh Fail" }, null);
    const f = await decide(bad.id, "approve");
    expect(f.approval.status).toBe("failed");
    expect((f.approval.result as { error: string }).error).toBe("github_error");
    spy.mockRestore();

    const tasks = [{ persona: "Coder", task: "do one" }];
    const ok = app.approvals.createProjectRequest({ name: "Gh Ok", firstTasks: tasks }, null);
    const d = await decide(ok.id, "approve");
    expect(d.approval.status).toBe("executed");
    expect((d.approval.result as { firstTasks: unknown }).firstTasks).toEqual(tasks);
  });

  it("reject leaves main unchanged", async () => {
    const { project, mergeRequest, decide, readyRun } = await setup();
    const run = await readyRun("a.txt");
    const before = git(project.repoPath, "rev-parse", "HEAD");
    const { approval } = await mergeRequest(run.id);
    const d = await decide(approval.id, "reject");
    expect(d.approval.status).toBe("rejected");
    expect(git(project.repoPath, "rev-parse", "HEAD")).toBe(before);
    expect(existsSync(join(project.repoPath, "a.txt"))).toBe(false);
  });

  it("branch moved after the request -> expired branch_changed", async () => {
    const { project, mergeRequest, decide, readyRun } = await setup();
    const run = await readyRun("a.txt");
    const { approval } = await mergeRequest(run.id);
    writeFileSync(join(run.worktreePath!, "extra.txt"), "x");
    git(run.worktreePath!, "add", "-A");
    git(run.worktreePath!, "commit", "-m", "more");
    const d = await decide(approval.id, "approve");
    expect(d.approval.status).toBe("expired");
    expect(d.approval.result).toEqual({ reason: "branch_changed" });
    expect(existsSync(join(project.repoPath, "a.txt"))).toBe(false);
  });

  /** Runs the merge directly so the exact refusal reason is visible. */
  const mergeDirect = async (s: Awaited<ReturnType<typeof setup>>, run: AgentRun, approval: Approval) => {
    const p = approval.payload as { branch: string; base: string; headSha: string };
    return mergeRunBranch(s.app.config, {
      repoPath: s.project.repoPath, ...p, worktreePath: run.worktreePath, githubUrl: null, message: "m",
    });
  };

  it("another branch checked out after the request -> base_changed, nothing merged", async () => {
    const s = await setup();
    const run = await s.readyRun("a.txt");
    const { approval } = await s.mergeRequest(run.id);
    git(s.project.repoPath, "checkout", "-b", "other");
    expect(await mergeDirect(s, run, approval)).toEqual({ merged: false, reason: "base_changed" });
    expect(existsSync(join(s.project.repoPath, "a.txt"))).toBe(false);
  });

  it("dirty main -> dirty_tree, nothing merged", async () => {
    const s = await setup();
    const run = await s.readyRun("a.txt");
    const { approval } = await s.mergeRequest(run.id);
    writeFileSync(join(s.project.repoPath, "scratch.txt"), "x");
    expect(await mergeDirect(s, run, approval)).toEqual({ merged: false, reason: "dirty_tree" });
    expect(existsSync(join(s.project.repoPath, "a.txt"))).toBe(false);
  });

  it("repo with a merge driver configured -> unsafe_repo_config and the driver never runs", async () => {
    const s = await setup();
    const run = await s.readyRun("a.txt");
    const { approval } = await s.mergeRequest(run.id);
    const marker = join(s.project.repoPath, "..", "merge-driver-marker");
    git(s.project.repoPath, "config", "merge.evil.driver", `touch ${marker}`);
    expect(await mergeDirect(s, run, approval)).toEqual({ merged: false, reason: "unsafe_repo_config" });
    expect(existsSync(marker)).toBe(false);
    expect(existsSync(join(s.project.repoPath, "a.txt"))).toBe(false);
  });

  it("conflict -> failed with files and a clean main tree", async () => {
    const { project, mergeRequest, decide, readyRun } = await setup();
    const run = await readyRun("a.txt");
    const { approval } = await mergeRequest(run.id);
    writeFileSync(join(project.repoPath, "a.txt"), "different on main\n");
    git(project.repoPath, "add", "-A");
    git(project.repoPath, "commit", "-m", "main change");
    const d = await decide(approval.id, "approve");
    expect(d.approval.status).toBe("failed");
    expect(d.approval.result).toEqual({ reason: "conflict", files: ["a.txt"] });
    expect(git(project.repoPath, "status", "--porcelain")).toBe("");
    expect(git(project.repoPath, "rev-parse", "-q", "--verify", "MERGE_HEAD")).toBe("");
  });

  it("run that is not succeeded or unknown -> 409 / 404", async () => {
    const { mergeRequest, runTask } = await setup();
    const failed = await runTask("error");
    expect(failed.status).toBe("failed");
    expect((await mergeRequest(failed.id)).res.statusCode).toBe(409);
    expect((await mergeRequest("00000000-0000-4000-8000-000000000000")).res.statusCode).toBe(404);
  });

  it("run without a branch -> 409 run_not_mergeable", async () => {
    const { app, mergeRequest, readyRun } = await setup();
    const run = await readyRun("a.txt");
    app.db.update(agentRuns).set({ branch: null }).where(eq(agentRuns.id, run.id)).run();
    const { res, approval } = await mergeRequest(run.id);
    expect(res.statusCode).toBe(409);
    expect(approval).toMatchObject({ error: "run_not_mergeable" });
  });

  it("unauthenticated approve is 401", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "POST", url: "/api/approvals/x/approve" });
    expect(res.statusCode).toBe(401);
  });

  it("create_project approval executes and the project exists", async () => {
    const { app, headers } = await setup();
    const a = app.approvals.createProjectRequest({ name: "Fresh", description: "d" }, null);
    expect(a.status).toBe("pending");
    const res = await app.inject({ method: "POST", url: `/api/approvals/${a.id}/approve`, headers });
    const done = res.json() as Approval;
    expect(done.status).toBe("executed");
    expect(app.db.select().from(projects).where(eq(projects.name, "Fresh")).get()).toBeTruthy();
    // a second request for the same name is refused at request time with 409 slug_taken
    expect(() => app.approvals.createProjectRequest({ name: "Fresh" }, null)).toThrow(
      expect.objectContaining({ statusCode: 409, code: "slug_taken" }),
    );
  });

  it("a pending approval older than 24h reads expired and cannot be approved", async () => {
    const { app, headers } = await setup();
    const a = app.approvals.createProjectRequest({ name: "Old" }, null);
    const old = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
    app.db.update(approvals).set({ createdAt: old }).where(eq(approvals.id, a.id)).run();
    const got = (await app.inject({ method: "GET", url: `/api/approvals/${a.id}`, headers })).json() as Approval;
    expect(got.status).toBe("expired");
    const res = await app.inject({ method: "POST", url: `/api/approvals/${a.id}/approve`, headers });
    expect(res.statusCode).toBe(409);
    const list = (await app.inject({ method: "GET", url: "/api/approvals?status=pending", headers })).json() as Approval[];
    expect(list).toHaveLength(0);
  });

  it("diff response has no worktreePath and never runs a repo-configured diff driver", async () => {
    const { app, headers, project, runTask } = await setup();
    const marker = join(project.repoPath, "..", "driver-marker");
    writeFileSync(join(project.repoPath, ".gitattributes"), "*.txt diff=evil\n");
    git(project.repoPath, "add", "-A");
    git(project.repoPath, "commit", "-m", "attrs");
    git(project.repoPath, "config", "diff.evil.command", `touch ${marker}`);
    git(project.repoPath, "config", "diff.evil.textconv", `touch ${marker}; cat`);
    const run = await runTask("write:b.txt");
    expect(run.status).toBe("succeeded");
    const res = await app.inject({ method: "GET", url: `/api/runs/${run.id}/diff`, headers });
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, unknown>;
    expect(body).not.toHaveProperty("worktreePath");
    expect(body.patch).toContain("b.txt");
    expect(existsSync(marker)).toBe(false);
  });
});
