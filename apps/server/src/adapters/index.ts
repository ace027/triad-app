import type { BackendAdapter } from "@agenthub/shared";
import type { Config } from "../config.ts";
import { createClaudeAdapter } from "./claude.ts";
import { createCodexAdapter } from "./codex.ts";

export function getAdapter(id: string, config: Config): BackendAdapter {
  if (id === "claude") return createClaudeAdapter(config);
  if (id === "codex") return createCodexAdapter(config);
  throw new Error(`Unknown backend adapter: ${id}`);
}
