import { execFile } from "node:child_process";
import { mkdir, readdir, writeFile } from "node:fs/promises";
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
  opts: { name: string; description: string },
  gitBin = "git",
): Promise<void> {
  const existing = await readdir(path).catch(() => null);
  if (existing && existing.length > 0) throw new Error(`${path} is not empty`);
  await mkdir(path, { recursive: true });
  await run(gitBin, ["init", "-b", "main"], path);
  await writeFile(join(path, "README.md"), `# ${opts.name}\n\n${opts.description}\n`);
  const id = ["-c", "user.name=Agent Hub", "-c", "user.email=agenthub@localhost"];
  await run(gitBin, [...id, "add", "README.md"], path);
  await run(gitBin, [...id, "commit", "-m", "Initial commit"], path);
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
