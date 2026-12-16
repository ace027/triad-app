import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { verifyPassword } from "../src/password.ts";
import { makeApp, PASSWORD } from "./helpers.ts";

let app: FastifyInstance;
let login: () => Promise<string>;
afterEach(async () => {
  await app.close();
});
async function setup() {
  ({ app, login } = await makeApp());
}
const me = (cookie?: string) =>
  app.inject({ method: "GET", url: "/api/auth/me", headers: cookie ? { cookie } : {} });

describe("auth", () => {
  it("health is public", async () => {
    await setup();
    const res = await app.inject({ url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it("me is 401 without cookie", async () => {
    await setup();
    expect((await me()).statusCode).toBe(401);
  });

  it("wrong password is 401", async () => {
    await setup();
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "nope" } });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: "invalid_credentials" });
  });

  it("right password sets httpOnly SameSite=Strict cookie and me works", async () => {
    await setup();
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: PASSWORD } });
    expect(res.statusCode).toBe(204);
    const c = res.cookies.find((x) => x.name === "ah_session")!;
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe("Strict");
    const ok = await me(`${c.name}=${c.value}`);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ authenticated: true });
  });

  it("tampered cookie is 401", async () => {
    await setup();
    const cookie = await login();
    const tampered = cookie.replace(/=\d+/, "=9999999999999");
    expect((await me(tampered)).statusCode).toBe(401);
  });

  it("expired cookie is 401", async () => {
    await setup();
    const old = app.signCookie(String(Date.now() - 31 * 24 * 60 * 60 * 1000));
    expect((await me(`ah_session=${old}`)).statusCode).toBe(401);
  });

  it("6th login attempt in a minute is 429", async () => {
    await setup();
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "nope" } });
      codes.push(res.statusCode);
    }
    expect(codes).toEqual([401, 401, 401, 401, 401, 429]);
  });

  it("logout clears the cookie", async () => {
    await setup();
    const cookie = await login();
    const res = await app.inject({ method: "POST", url: "/api/auth/logout", headers: { cookie } });
    expect(res.statusCode).toBe(204);
    const c = res.cookies.find((x) => x.name === "ah_session")!;
    expect(c.value).toBe("");
    expect(c.expires!.getTime()).toBeLessThan(Date.now());
  });

  it("unknown api route without cookie is 401", async () => {
    await setup();
    expect((await app.inject({ url: "/api/nope" })).statusCode).toBe(401);
  });

  it("unknown api route with cookie is JSON 404; non-API path is not 401", async () => {
    await setup();
    const cookie = await login();
    const api = await app.inject({ url: "/api/nope", headers: { cookie } });
    expect(api.statusCode).toBe(404);
    expect(api.json()).toEqual({ error: "not_found" });
    expect((await app.inject({ url: "/" })).statusCode).toBe(404);
  });

  it("malformed stored hash never verifies", () => {
    expect(verifyPassword("x", "garbage")).toBe(false);
    expect(verifyPassword("x", "scrypt$%%$%%")).toBe(false);
  });
});
