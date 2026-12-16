import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Config } from "../config.ts";

const exec = promisify(execFile);
const PATCH_LIMIT = 200_000;

export async function git(config: Config, args: string[]): Promise<string> {
  try {
    const { stdout } = await exec(config.GIT_BIN, ["-c", "core.fsmonitor=false", ...args], { timeout: 60_000, maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (e) {
    const err = e as { stderr?: string; message: string };
    throw new Error(`git ${args.join(" ")} failed: ${(err.stderr || err.message).trim()}`);
  }
}

export async function currentBranch(config: Config, repoPath: string): Promise<string> {
  return (await git(config, ["-C", repoPath, "rev-parse", "--abbrev-ref", "HEAD"])).trim();
}

export async function createWorktree(
  config: Config,
  repoPath: string,
  projectSlug: string,
  runId: string,
): Promise<{ branch: string; worktreePath: string; base: string }> {
  const base = await currentBranch(config, repoPath);
  const branch = `agent/${runId.slice(0, 8)}`;
  const dir = join(config.DATA_DIR, "worktrees", projectSlug);
  await mkdir(dir, { recursive: true });
  const worktreePath = join(dir, runId);
  await git(config, ["-C", repoPath, "worktree", "add", "-b", branch, worktreePath, base]);
  return { branch, worktreePath, base };
}

export async function commitIfChanged(config: Config, worktreePath: string, message: string): Promise<boolean> {
  const status = await git(config, ["-C", worktreePath, "status", "--porcelain"]);
  if (!status.trim()) return false;
  await git(config, ["-C", worktreePath, "add", "-A"]);
  await git(config, [
    "-C", worktreePath, "-c", "user.name=Agent Hub", "-c", "user.email=agenthub@localhost", "commit", "-m", message,
  ]);
  return true;
}

export async function diffForBranch(
  config: Config,
  repoPath: string,
  base: string,
  branch: string,
): Promise<{ stat: string; patch: string; truncated: boolean }> {
  const range = `${base}...${branch}`;
  const stat = await git(config, ["-C", repoPath, "diff", "--no-ext-diff", "--no-textconv", "--stat", range]);
  const patch = await git(config, ["-C", repoPath, "diff", "--no-ext-diff", "--no-textconv", range]);
  const truncated = patch.length > PATCH_LIMIT;
  return { stat, patch: truncated ? patch.slice(0, PATCH_LIMIT) : patch, truncated };
}
