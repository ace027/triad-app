import type { FastifyInstance } from "fastify";
import type { SettingsView } from "@agenthub/shared";
import { getSettings, InvalidError, updateSettings } from "./service.ts";

export async function settingsRoutes(app: FastifyInstance) {
  app.setErrorHandler((e, _req, reply) => {
    if (e instanceof InvalidError) return reply.code(400).send({ error: "invalid", issues: e.issues });
    return reply.send(e);
  });

  const view = (): SettingsView => ({
    ...getSettings(app.db),
    readOnly: {
      dataDir: app.config.DATA_DIR,
      claudeBin: app.config.CLAUDE_BIN,
      codexBin: app.config.CODEX_BIN,
      claudePermissionMode: app.config.CLAUDE_PERMISSION_MODE,
      // shortcut: CODEX_SANDBOX is not in Config yet (config.ts is outside this plan); read env directly.
      codexSandbox: process.env.CODEX_SANDBOX ?? "workspace-write",
    },
  });

  app.get("/api/settings", async () => view());

  app.patch("/api/settings", async (req) => {
    updateSettings(app.db, req.body);
    app.onCapsChanged();
    return view();
  });
}
