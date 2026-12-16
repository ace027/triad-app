import { execFile } from "node:child_process";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

export class CommandError extends Error {
  constructor(bin: string, args: string[], public stderr: string) {
    super(`${bin} ${args.join(" ")} failed: ${stderr}`);
  }
}

async function run(bin: string, args: string[], cwd?: string): Promise<string> {
  try {
    const { stdout } = await exec(bin, args, {
      cwd,
      timeout: 60_000,
      env: { ...process.env, GH_PROMPT_DISABLED: "1" },
    });
    return stdout;
  } catch (e) {
    const err = e as { stderr?: string; message: string };
    throw new CommandError(bin, args, (err.stderr || err.message).trim());
  }
}

export async function initRepo(
  path: string,
  opts: { name: string; description: string; files?: Record<string, string> },
  gitBin = "git",
): Promise<void> {
  const existing = await readdir(path).catch(() => null);
  if (existing && existing.length > 0) throw new Error(`${path} is not empty`);
  await mkdir(path, { recursive: true });
  await run(gitBin, ["init", "-b", "main"], path);
  await writeFile(join(path, "README.md"), `# ${opts.name}\n\n${opts.description}\n`);
  const extra = Object.entries(opts.files ?? {});
  for (const [file, content] of extra) await writeFile(join(path, file), content);
  const identity = ["-c", "user.name=Agent Hub", "-c", "user.email=agenthub@localhost"];
  await run(gitBin, [...identity, "add", "README.md", ...extra.map(([f]) => f)], path);
  await run(gitBin, [...identity, "commit", "-m", "Initial commit"], path);
}

export async function createGithubRemote(
  path: string,
  slug: string,
  owner: string,
  ghBin = "gh",
): Promise<string> {
  const target = owner ? `${owner}/${slug}` : slug;
  const out = await run(
    ghBin,
    ["repo", "create", target, "--private", "--source", path, "--remote", "origin", "--push"],
    path,
  );
  const urls = out.match(/https:\/\/github\.com\/\S+/g);
  if (urls) return urls[urls.length - 1]!;
  return (await run(ghBin, ["repo", "view", "--json", "url", "-q", ".url"], path)).trim();
}

/** Best-effort cleanup of a remote left behind by a failed create; needs the gh delete_repo scope, so errors are ignored. */
export async function deleteGithubRemote(slug: string, owner: string, ghBin = "gh"): Promise<void> {
  await run(ghBin, ["repo", "delete", owner ? `${owner}/${slug}` : slug, "--yes"]).catch(() => {});
}

// Same hardening as approvals/merge.ts (which stays untouched): no hooks, no repo-chosen ssh or ext:: transport, no user/system config.
const HARDEN = [
  "-c", "core.fsmonitor=false", "-c", "core.sshCommand=ssh", "-c", "protocol.ext.allow=never",
  "-c", "core.hooksPath=/dev/null", "-c", "user.name=Agent Hub", "-c", "user.email=agenthub@localhost",
];
const ENV_ALLOWLIST = ["PATH", "HOME", "LANG", "LC_ALL", "TERM", "TZ", "USER", "SSH_AUTH_SOCK"];

export type SpecCommitOutcome =
  | { committed: true; pushError?: string }
  | { committed: false; reason: "base_changed" | "dirty_tree" | "unsafe_repo_config" };

/** Commits SPEC.md on the project's main checkout. shortcut: the default branch is assumed to be "main" (initRepo creates it), revisit if imported repos are supported. */
export async function commitSpec(
  repoPath: string,
  markdown: string,
  opts: { gitBin: string; push: boolean },
): Promise<SpecCommitOutcome> {
  const env: NodeJS.ProcessEnv = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  for (const k of ENV_ALLOWLIST) if (process.env[k] !== undefined) env[k] = process.env[k];
  const g = async (...args: string[]) => {
    try {
      return (await exec(opts.gitBin, [...HARDEN, "-C", repoPath, ...args], { env, timeout: 60_000 })).stdout;
    } catch (e) {
      const err = e as { stderr?: string; message: string };
      throw new Error(`git ${args.join(" ")} failed: ${(err.stderr || err.message).trim()}`);
    }
  };
  // Before any command that could run a configured filter: refuse repos that define them.
  const unsafe = await g("config", "--local", "--get-regexp", "^(merge\\..*\\.driver|filter\\..*)$").then(
    (out) => out.trim() !== "",
    () => false, // exit 1 = no match
  );
  if (unsafe) return { committed: false, reason: "unsafe_repo_config" };
  if ((await g("rev-parse", "--abbrev-ref", "HEAD")).trim() !== "main") return { committed: false, reason: "base_changed" };
  if ((await g("status", "--porcelain")).trim()) return { committed: false, reason: "dirty_tree" };

  // Remove first so a SPEC.md symlink committed by a worker is replaced, not followed.
  await rm(join(repoPath, "SPEC.md"), { force: true });
  await writeFile(join(repoPath, "SPEC.md"), markdown);
  await g("add", "SPEC.md");
  if ((await g("status", "--porcelain")).trim()) await g("commit", "-m", "Update SPEC.md");
  if (opts.push) {
    try {
      await g("push", "origin", "main");
    } catch (e) {
      return { committed: true, pushError: (e as Error).message };
    }
  }
  return { committed: true };
}
