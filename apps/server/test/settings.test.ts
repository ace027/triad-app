import { afterEach, describe, expect, it } from "vitest";
import { makeApp } from "./helpers.ts";

const apps: Array<{ close(): Promise<unknown> }> = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
});

async function setup(dir?: string) {
  const { app, login } = await makeApp({}, dir);
  apps.push(app);
  return { app, headers: { cookie: await login() } };
}

describe("settings api", () => {
  it("requires auth", async () => {
    const { app } = await setup();
    expect((await app.inject({ method: "GET", url: "/api/settings" })).statusCode).toBe(401);
  });

  it("returns defaults and read-only values", async () => {
    const { app, headers } = await setup();
    const body = (await app.inject({ method: "GET", url: "/api/settings", headers })).json();
    expect(body.globalMaxParallel).toBe(4);
    expect(Object.keys(body.readOnly).sort()).toEqual(["claudeBin", "claudePermissionMode", "codexBin", "codexSandbox", "dataDir"]);
    expect(body.readOnly.dataDir).toBe(app.config.DATA_DIR);
  });

  it("persists a patch across a rebuild and validates range", async () => {
    const { app, headers } = await setup();
    const res = await app.inject({ method: "PATCH", url: "/api/settings", headers, payload: { globalMaxParallel: 8 } });
    expect(res.json().globalMaxParallel).toBe(8);
    for (const v of [0, 33]) {
      expect((await app.inject({ method: "PATCH", url: "/api/settings", headers, payload: { globalMaxParallel: v } })).statusCode).toBe(400);
    }
    const dir = app.config.DATA_DIR;
    await app.close();
    apps.pop();
    const again = await setup(dir);
    expect((await again.app.inject({ method: "GET", url: "/api/settings", headers: again.headers })).json().globalMaxParallel).toBe(8);
  });
});
