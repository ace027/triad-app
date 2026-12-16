import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import { z } from "zod";
import type { Config } from "./config.ts";
import { verifyPassword } from "./password.ts";

export const requireAuthExempt = ["/api/health", "/api/auth/login"] as const;

const COOKIE = "ah_session";
const MAX_AGE_S = 30 * 24 * 60 * 60;
const LoginBody = z.object({ password: z.string().min(1) });

const plugin: FastifyPluginAsync<{ config: Config }> = async (app, { config }) => {
  const cookieOpts = {
    path: "/",
    httpOnly: true,
    sameSite: "strict" as const,
    secure: config.COOKIE_SECURE,
  };

  function hasSession(raw: string | undefined): boolean {
    if (!raw) return false;
    const u = app.unsignCookie(raw);
    if (!u.valid || !u.value) return false;
    const issued = Number(u.value);
    return Number.isFinite(issued) && Date.now() - issued < MAX_AGE_S * 1000;
  }

  app.addHook("onRequest", async (req, reply) => {
    const path = req.url.split("?")[0]!;
    if (!path.startsWith("/api/") || (requireAuthExempt as readonly string[]).includes(path)) return;
    if (!hasSession(req.cookies[COOKIE])) return reply.code(401).send({ error: "unauthorized" });
  });

  app.post(
    "/api/auth/login",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const body = LoginBody.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: "bad_request" });
      if (!verifyPassword(body.data.password, config.AUTH_PASSWORD_HASH)) {
        return reply.code(401).send({ error: "invalid_credentials" });
      }
      reply.setCookie(COOKIE, String(Date.now()), { ...cookieOpts, signed: true, maxAge: MAX_AGE_S });
      return reply.code(204).send();
    },
  );

  app.post("/api/auth/logout", async (_req, reply) => {
    reply.clearCookie(COOKIE, cookieOpts);
    return reply.code(204).send();
  });

  app.get("/api/auth/me", async () => ({ authenticated: true }));
};

export const authPlugin = fp(plugin, { name: "auth" });
