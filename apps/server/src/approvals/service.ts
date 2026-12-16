import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { ApprovalStatus, type ApprovalKind, CreateProjectRequestInput, type Approval, type CreateProjectPayload, type WriteSpecPayload } from "@agenthub/shared";
import type { FastifyBaseLogger } from "fastify";
import type { Config } from "../config.ts";
import type { Db } from "../db/client.ts";
import { agentRuns, approvals, projects } from "../db/schema.ts";
import { commitSpec } from "../projects/git.ts";
import { GithubError, InvalidError, SlugTakenError, type createService } from "../projects/service.ts";
import { slugify } from "../projects/slug.ts";
import { currentBranch, git } from "../runs/worktree.ts";
import { mergeRunBranch } from "./merge.ts";

const EXPIRY_MS = 24 * 60 * 60 * 1000;

export class ApprovalError extends Error {
  constructor(public statusCode: number, public code: string, public issues?: unknown) {
    super(code);
  }
}

type Row = typeof approvals.$inferSelect;
type Deps = {
  db: Db;
  config: Config;
  projects: ReturnType<typeof createService>;
  log: FastifyBaseLogger;
};

export class ApprovalService {
  private decided = new Set<(a: Approval) => void>();
  private changed = new Set<(a: Approval) => void>();
  // Merges mutate the project repo's main checkout, so they run one at a time.
  private mergeQueue: Promise<unknown> = Promise.resolve();

  constructor(private d: Deps) {
    this.recover().catch((e) => d.log.error({ err: e }, "approval recovery failed"));
  }

  /** Settles rows left `approved` with no result by a stop/crash mid-execution. */
  async recover(): Promise<void> {
    const stuck = this.d.db.select().from(approvals).where(and(eq(approvals.status, "approved"), isNull(approvals.result))).all();
    for (const row of stuck) {
      let merged = false;
      if (row.kind === "create_project") {
        const p = JSON.parse(row.payload) as CreateProjectPayload;
        const project = this.d.db.select().from(projects).where(eq(projects.name, p.name)).get();
        if (project) {
          this.finish(row.id, "executed", { projectId: project.id, slug: project.slug, githubUrl: project.githubUrl, firstTasks: p.firstTasks, recovered: true });
          continue;
        }
      } else if ((row.kind as ApprovalKind) === "write_spec") {
        const p = JSON.parse(row.payload) as WriteSpecPayload;
        const project = this.d.db.select().from(projects).where(eq(projects.id, p.projectId)).get();
        // commitSpec commits before projects.spec is updated, so a crash between them leaves only the repo ahead.
        let done = project?.spec === p.markdown;
        if (project && !done) {
          done = await git(this.d.config, ["-C", project.repoPath, "show", "HEAD:SPEC.md"]).then((s) => s === p.markdown, () => false);
          if (done) this.d.db.update(projects).set({ spec: p.markdown, updatedAt: new Date().toISOString() }).where(eq(projects.id, p.projectId)).run();
        }
        if (done) {
          this.finish(row.id, "executed", { projectId: p.projectId, committed: true, recovered: true });
          continue;
        }
      }
      if (row.kind === "merge_result") {
        const p = JSON.parse(row.payload) as { projectId: string; base: string; headSha: string };
        const project = this.d.db.select().from(projects).where(eq(projects.id, p.projectId)).get();
        try {
          if (project) await git(this.d.config, ["-C", project.repoPath, "merge-base", "--is-ancestor", p.headSha, p.base]);
          merged = !!project;
        } catch {
          // not an ancestor (or repo unreadable): treat as not merged
        }
      }
      if (merged) this.finish(row.id, "executed", { recovered: true });
      else this.finish(row.id, "failed", { error: "interrupted" });
    }
  }

  private toApproval(row: Row): Approval {
    if (row.status === "pending" && Date.now() - Date.parse(row.createdAt) > EXPIRY_MS) {
      this.d.db.update(approvals).set({ status: "expired" }).where(and(eq(approvals.id, row.id), eq(approvals.status, "pending"))).run();
      row = { ...row, status: "expired" };
    }
    return {
      id: row.id,
      kind: row.kind,
      chatId: row.chatId,
      payload: JSON.parse(row.payload),
      status: row.status,
      result: row.result === null ? null : JSON.parse(row.result),
      createdAt: row.createdAt,
      decidedAt: row.decidedAt,
    };
  }

  private insert(kind: ApprovalKind, chatId: string | null, payload: unknown): Approval {
    const row: Row = {
      // cast: db/schema.ts (off limits here) still types the column enum without write_spec; the column has no CHECK. Add it there when schema is next touched.
      id: randomUUID(), kind: kind as Row["kind"], chatId, payload: JSON.stringify(payload), status: "pending",
      result: null, createdAt: new Date().toISOString(), decidedAt: null,
    };
    this.d.db.insert(approvals).values(row).run();
    const a = this.toApproval(row);
    this.publish(this.changed, a);
    return a;
  }

  private publish(set: Set<(a: Approval) => void>, a: Approval) {
    for (const fn of set) {
      try {
        fn(a);
      } catch (e) {
        this.d.log.error({ err: e }, "approval listener failed");
      }
    }
  }

  async createMergeRequest(runId: string, chatId: string | null): Promise<Approval> {
    const run = this.d.db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
    if (!run) throw new ApprovalError(404, "run_not_found");
    if (run.status !== "succeeded" || !run.branch) throw new ApprovalError(409, "run_not_mergeable");
    const project = this.d.projects.get(run.projectId);
    if (!project) throw new ApprovalError(404, "run_not_found");
    let headSha: string;
    let base: string;
    try {
      headSha = (await git(this.d.config, ["-C", project.repoPath, "rev-parse", "--verify", `refs/heads/${run.branch}`])).trim();
      base = await currentBranch(this.d.config, project.repoPath);
    } catch {
      throw new ApprovalError(409, "run_not_mergeable");
    }
    return this.insert("merge_result", chatId, { runId, projectId: project.id, branch: run.branch, base, headSha });
  }

  createProjectRequest(input: unknown, chatId: string | null): Approval {
    const parsed = CreateProjectRequestInput.safeParse(input);
    if (!parsed.success) throw new ApprovalError(400, "invalid", parsed.error.issues);
    const { name, description, stack, spec, firstTasks } = parsed.data;
    const slug = slugify(name);
    const taken = this.d.db.select({ id: projects.id }).from(projects).where(or(eq(projects.slug, slug), eq(projects.name, name))).get();
    // A leftover repos/<slug> directory makes projects.create() pick a different slug than the card shows.
    if (taken || existsSync(join(this.d.config.DATA_DIR, "repos", slug))) throw new ApprovalError(409, "slug_taken");
    const payload: CreateProjectPayload = {
      name, description: description ?? "", slug, visibility: "private",
      stack: stack ?? null, spec: spec ?? null, firstTasks: firstTasks ?? [],
    };
    return this.insert("create_project", chatId, payload);
  }

  createSpecRequest(input: { projectId: string; markdown: string }, chatId: string | null): Approval {
    const project = this.d.projects.get(input.projectId);
    if (!project) throw new ApprovalError(404, "project_not_found");
    const payload: WriteSpecPayload = { projectId: project.id, projectName: project.name, markdown: input.markdown };
    return this.insert("write_spec", chatId, payload);
  }

  list(f: { status?: ApprovalStatus; chatId?: string } = {}): Approval[] {
    const conds = [];
    if (f.chatId) conds.push(eq(approvals.chatId, f.chatId));
    if (f.status) conds.push(eq(approvals.status, f.status));
    const rows = this.d.db.select().from(approvals).where(and(...conds)).orderBy(desc(approvals.createdAt)).all();
    const all = rows.map((r) => this.toApproval(r));
    // stale pending rows read back as expired, so re-filter after toApproval
    return f.status ? all.filter((a) => a.status === f.status) : all;
  }

  get(id: string): Approval | undefined {
    const row = this.d.db.select().from(approvals).where(eq(approvals.id, id)).get();
    return row ? this.toApproval(row) : undefined;
  }

  onDecided(fn: (a: Approval) => void): () => void {
    this.decided.add(fn);
    return () => this.decided.delete(fn);
  }

  onChange(fn: (a: Approval) => void): () => void {
    this.changed.add(fn);
    return () => this.changed.delete(fn);
  }

  async decide(id: string, decision: "approve" | "reject"): Promise<Approval> {
    const cur = this.get(id); // also expires a stale pending row
    if (!cur) throw new ApprovalError(404, "not_found");
    if (cur.status !== "pending") throw new ApprovalError(409, "not_pending");
    const next = decision === "approve" ? "approved" : "rejected";
    // Atomic claim: only one caller can move a row out of pending.
    const claimed = this.d.db
      .update(approvals)
      .set({ status: next, decidedAt: new Date().toISOString() })
      .where(and(eq(approvals.id, id), eq(approvals.status, "pending")))
      .run();
    if (claimed.changes !== 1) throw new ApprovalError(409, "not_pending");
    this.publish(this.changed, this.get(id)!);
    if (decision === "reject") return this.finish(id, "rejected", null);

    const outcome = await this.execute(cur).catch((e): { status: ApprovalStatus; result: unknown } => ({
      status: "failed",
      result: { error: "internal", message: e instanceof Error ? e.message : String(e) },
    }));
    return this.finish(id, outcome.status, outcome.result);
  }

  private finish(id: string, status: ApprovalStatus, result: unknown): Approval {
    this.d.db.update(approvals).set({ status, result: result === null ? null : JSON.stringify(result) }).where(eq(approvals.id, id)).run();
    const a = this.get(id)!;
    this.publish(this.changed, a);
    this.publish(this.decided, a);
    return a;
  }

  private async execute(a: Approval): Promise<{ status: ApprovalStatus; result: unknown }> {
    if (a.kind === "create_project") {
      const p = a.payload as CreateProjectPayload;
      try {
        const project = await this.d.projects.create(
          { name: p.name, description: p.description },
          { spec: p.spec, stack: p.stack },
        );
        return {
          status: "executed",
          result: { projectId: project.id, slug: project.slug, githubUrl: project.githubUrl, firstTasks: p.firstTasks },
        };
      } catch (e) {
        const error = e instanceof SlugTakenError ? "name_taken" : e instanceof GithubError ? "github_error" : e instanceof InvalidError ? "invalid" : "internal";
        return { status: "failed", result: { error, message: e instanceof Error ? e.message : String(e) } };
      }
    }
    if (a.kind === "write_spec") {
      const p = a.payload as WriteSpecPayload;
      const project = this.d.projects.get(p.projectId);
      if (!project) return { status: "failed", result: { error: "not_found" } };
      // The spec commit mutates the main checkout, so it shares the merge queue.
      const job = this.mergeQueue.then(() =>
        commitSpec(project.repoPath, p.markdown, { gitBin: this.d.config.GIT_BIN, push: !!project.githubUrl && this.d.config.GITHUB_ENABLED }));
      this.mergeQueue = job.catch(() => {});
      const c = await job;
      if (!c.committed) return { status: "failed", result: { reason: c.reason } };
      this.d.db.update(projects).set({ spec: p.markdown, updatedAt: new Date().toISOString() }).where(eq(projects.id, p.projectId)).run();
      return { status: "executed", result: { projectId: p.projectId, committed: true, ...(c.pushError ? { pushError: c.pushError } : {}) } };
    }
    const p = a.payload as { runId: string; projectId: string; branch: string; base: string; headSha: string };
    const run = this.d.db.select().from(agentRuns).where(eq(agentRuns.id, p.runId)).get();
    const project = this.d.db.select().from(projects).where(eq(projects.id, p.projectId)).get();
    if (!run || !project) return { status: "failed", result: { error: "not_found" } };
    const message = `Merge agent run ${run.id.slice(0, 8)}: ${run.task.split("\n")[0]!.slice(0, 100)}`;
    const job = this.mergeQueue.then(() =>
      mergeRunBranch(this.d.config, {
        repoPath: project.repoPath, branch: p.branch, base: p.base, headSha: p.headSha,
        worktreePath: run.worktreePath, githubUrl: project.githubUrl, message,
      }));
    this.mergeQueue = job.catch(() => {});
    const m = await job;
    if (m.merged) return { status: "executed", result: { mergeSha: m.mergeSha, ...(m.pushError ? { pushError: m.pushError } : {}) } };
    if (m.reason === "branch_changed" || m.reason === "base_changed") return { status: "expired", result: { reason: m.reason } };
    if (m.reason === "conflict") return { status: "failed", result: { reason: m.reason, files: m.files } };
    return { status: "failed", result: { reason: m.reason } };
  }
}
