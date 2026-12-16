import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { hashPassword } from "../src/password.ts";

export const PASSWORD = "correct horse";
const HASH = hashPassword(PASSWORD);

export async function makeApp(overrides: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "agenthub-"));
  const config = loadConfig({
    DATA_DIR: dir,
    AUTH_PASSWORD_HASH: HASH,
    SESSION_SECRET: "x".repeat(40),
    GITHUB_ENABLED: "false",
    WEB_DIST: join(dir, "no-web"),
    ...overrides,
  });
  const app = await buildApp(config);
  async function login(): Promise<string> {
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: PASSWORD } });
    if (res.statusCode !== 204) throw new Error(`login failed: ${res.statusCode}`);
    const c = res.cookies.find((x) => x.name === "ah_session")!;
    return `${c.name}=${c.value}`;
  }
  return { app, login };
}
