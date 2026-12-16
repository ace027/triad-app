import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ApprovalService } from "./approvals/service.ts";
import { approvalRoutes } from "./approvals/routes.ts";
import { authPlugin } from "./auth.ts";
import { ChatManager } from "./chat/manager.ts";
import { chatRoutes } from "./chat/routes.ts";
import type { Config } from "./config.ts";
import { openDb, type Db } from "./db/client.ts";
import { getAdapter } from "./adapters/index.ts";
import { TokenStore } from "./mcp/tokens.ts";
import { mcpPlugin } from "./mcp/server.ts";
import { personaRoutes } from "./personas/routes.ts";
import { seedPersonas } from "./personas/seed.ts";
import { settingsRoutes } from "./settings/routes.ts";
import { projectRoutes } from "./projects/routes.ts";
import { createService } from "./projects/service.ts";
import { RunManager } from "./runs/manager.ts";
import { runRoutes } from "./runs/routes.ts";

declare module "fastify" {
  interface FastifyInstance {
    db: Db;
    config: Config;
    runs: RunManager;
    approvals: ApprovalService;
    mcpTokens: TokenStore;
    chats: ChatManager;
    onCapsChanged: () => void;
  }
}

export async function buildApp(config: Config): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });

  const { db, sqlite } = openDb(config.DATA_DIR);
  app.decorate("db", db);
  app.decorate("config", config);
  seedPersonas(db);
  app.decorate("onCapsChanged", () => {});
  const runs = new RunManager({ db, config, getAdapter, log: app.log });
  app.decorate("runs", runs);
  app.onCapsChanged = () => app.runs.pump();
  app.decorate("approvals", new ApprovalService({ db, config, projects: createService(db, config), log: app.log }));
  app.decorate("mcpTokens", new TokenStore());
  app.decorate(
    "chats",
    new ChatManager({
      db, config, getAdapter, runs, approvals: app.approvals, tokens: app.mcpTokens, log: app.log,
      port: () => {
        const a = app.server.address();
        return a && typeof a === "object" ? a.port : config.PORT;
      },
    }),
  );
  runs.reconcile();
  app.addHook("onClose", async () => {
    await app.chats.shutdown();
    await runs.shutdown();
    sqlite.close();
  });

  await app.register(cookie, { secret: config.SESSION_SECRET });
  await app.register(rateLimit, { global: false });
  await app.register(authPlugin, { config });
  await app.register(websocket);

  await app.register(mcpPlugin);
  await app.register(projectRoutes);
  await app.register(runRoutes);
  await app.register(approvalRoutes);
  await app.register(chatRoutes);
  await app.register(personaRoutes);
  await app.register(settingsRoutes);

  app.get("/api/health", async () => ({ ok: true }));

  const hasWeb = existsSync(join(config.WEB_DIST, "index.html"));
  if (hasWeb) await app.register(fastifyStatic, { root: config.WEB_DIST });

  app.setNotFoundHandler((req, reply) => {
    const isApi = req.url === "/api" || req.url.startsWith("/api/");
    if (hasWeb && req.method === "GET" && !isApi) return reply.sendFile("index.html");
    return reply.code(404).send({ error: "not_found" });
  });

  return app;
}
