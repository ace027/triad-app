import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Config } from "../config.ts";

const exec = promisify(execFile);

export type MergeInput = {
  repoPath: string;
  branch: string;
  base: string;
  headSha: string;
  worktreePath: string | null;
  githubUrl: string | null;
  message: string;
};
export type MergeOutcome =
  | { merged: true; mergeSha: string; pushError?: string }
  | { merged: false; reason: "branch_changed" | "base_changed" | "dirty_tree" | "unsafe_repo_config" | "conflict"; files?: string[] };

// Repo-configured hooks never run: hooksPath points at nothing.
const NO_HOOKS = ["-c", "core.hooksPath=/dev/null"];
const IDENTITY = ["-c", "user.name=Agent Hub", "-c", "user.email=agenthub@localhost"];
// No repo-chosen ssh command or ext:: transport, and no user/system git config.
const HARDEN = ["-c", "core.fsmonitor=false", "-c", "core.sshCommand=ssh", "-c", "protocol.ext.allow=never"];
const ENV_ALLOWLIST = ["PATH", "HOME", "LANG", "LC_ALL", "TERM", "TZ", "USER", "SSH_AUTH_SOCK"];

function gitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  for (const k of ENV_ALLOWLIST) if (process.env[k] !== undefined) env[k] = process.env[k];
  return env;
}

export async function mergeRunBranch(config: Config, input: MergeInput): Promise<MergeOutcome> {
  const g = async (...args: string[]) => {
    const full = [...HARDEN, "-C", input.repoPath, ...NO_HOOKS, ...IDENTITY, ...args];
    try {
      return (await exec(config.GIT_BIN, full, { env: gitEnv(), timeout: 60_000, maxBuffer: 64 * 1024 * 1024 })).stdout;
    } catch (e) {
      const err = e as { stderr?: string; message: string };
      throw new Error(`git ${args.join(" ")} failed: ${(err.stderr || err.message).trim()}`);
    }
  };

  // First, before any command that could run a configured driver or filter: refuse repos that define them.
  const unsafe = await g("config", "--local", "--get-regexp", "^(merge\\..*\\.driver|filter\\..*)$").then(
    (out) => out.trim() !== "",
    () => false, // exit 1 = no match
  );
  if (unsafe) return { merged: false, reason: "unsafe_repo_config" };

  const head = (await g("rev-parse", "--verify", `refs/heads/${input.branch}`).catch(() => "")).trim();
  if (head !== input.headSha) return { merged: false, reason: "branch_changed" };

  // The merge lands on HEAD: it must still be the base the user approved, and clean.
  const onBranch = (await g("rev-parse", "--abbrev-ref", "HEAD").catch(() => "")).trim();
  if (onBranch !== input.base) return { merged: false, reason: "base_changed" };
  if ((await g("status", "--porcelain")).trim()) return { merged: false, reason: "dirty_tree" };

  try {
    await g("merge", "--no-ff", "--no-edit", "-m", input.message, input.headSha);
  } catch (e) {
    const files = (await g("diff", "--name-only", "--diff-filter=U").catch(() => ""))
      .split("\n").map((f) => f.trim()).filter(Boolean);
    const aborted = await g("merge", "--abort").then(() => true, () => false);
    if (!files.length && !aborted) throw e; // not a conflict: nothing to abort, surface the real error
    return { merged: false, reason: "conflict", files };
  }

  const mergeSha = (await g("rev-parse", "HEAD")).trim();
  // The merge is done; cleanup problems must not turn it into a failure.
  if (input.worktreePath) await g("worktree", "remove", "--force", input.worktreePath).catch(() => {});
  await g("branch", "-D", input.branch).catch(() => {});

  if (input.githubUrl && config.GITHUB_ENABLED) {
    try {
      await g("push", "origin", input.base);
    } catch (e) {
      return { merged: true, mergeSha, pushError: (e as Error).message };
    }
  }
  return { merged: true, mergeSha };
}
