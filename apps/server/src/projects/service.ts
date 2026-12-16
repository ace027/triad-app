import { desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { CreateProjectInput, UpdateProjectInput, type Project } from "@agenthub/shared";
import type { Config } from "../config.ts";
import type { Db } from "../db/client.ts";
import { projects } from "../db/schema.ts";
import { CommandError, createGithubRemote, initRepo } from "./git.ts";
import { slugify } from "./slug.ts";

export class SlugTakenError extends Error {}
export class GithubError extends Error {}
export class InvalidError extends Error {
  constructor(public issues: unknown) {
    super("invalid");
  }
}

export function createService(db: Db, config: Config) {
  const list = (): Project[] => db.select().from(projects).orderBy(desc(projects.updatedAt)).all();
  const get = (id: string): Project | undefined => db.select().from(projects).where(eq(projects.id, id)).get();

  const inFlightNames = new Set<string>();
  const inFlightSlugs = new Set<string>();

  async function create(input: unknown): Promise<Project> {
    const parsed = CreateProjectInput.safeParse(input);
    if (!parsed.success) throw new InvalidError(parsed.error.issues);
    const { name, description = "" } = parsed.data;
    // No await between these checks and the adds below, so one request owns a name and slug.
    if (inFlightNames.has(name) || db.select().from(projects).where(eq(projects.name, name)).get()) {
      throw new SlugTakenError(name);
    }
    const base = slugify(name);
    let slug = base;
    for (
      let n = 2;
      inFlightSlugs.has(slug) || db.select().from(projects).where(eq(projects.slug, slug)).get() || existsSync(join(config.DATA_DIR, "repos", slug));
      n++
    ) {
      slug = `${base}-${n}`;
    }
    inFlightNames.add(name);
    inFlightSlugs.add(slug);
    const repoPath = join(config.DATA_DIR, "repos", slug);
    let githubUrl: string | null = null;
    try {
      await initRepo(repoPath, { name, description }, config.GIT_BIN);
      if (config.GITHUB_ENABLED) {
        try {
          githubUrl = await createGithubRemote(repoPath, slug, config.GITHUB_OWNER, config.GH_BIN);
        } catch (e) {
          throw new GithubError(e instanceof CommandError ? e.stderr : String(e));
        }
      }
      const now = new Date().toISOString();
      const row: Project = {
        id: randomUUID(), name, slug, description, repoPath, githubUrl,
        status: "active", createdAt: now, updatedAt: now,
      };
      db.insert(projects).values(row).run();
      return row;
    } catch (e) {
      // This request owns repoPath: the slug was free and reserved above.
      await rm(repoPath, { recursive: true, force: true });
      throw e;
    } finally {
      inFlightNames.delete(name);
      inFlightSlugs.delete(slug);
    }
  }

  function update(id: string, input: unknown): Project | undefined {
    const parsed = UpdateProjectInput.safeParse(input);
    if (!parsed.success) throw new InvalidError(parsed.error.issues);
    if (!get(id)) return undefined;
    db.update(projects).set({ ...parsed.data, updatedAt: new Date().toISOString() }).where(eq(projects.id, id)).run();
    return get(id);
  }

  // Deletes the row only; local and GitHub repos are kept.
  function remove(id: string): Project | undefined {
    const p = get(id);
    if (p) db.delete(projects).where(eq(projects.id, id)).run();
    return p;
  }

  return { list, get, create, update, remove };
}
