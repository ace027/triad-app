import type { BackendAdapter, ParsedEvent } from "@agenthub/shared";
import type { Config } from "../config.ts";

import { SUMMARY_LIMIT, TOOL_OUTPUT_LIMIT, trunc } from "./util.ts";

function toolResultText(content: unknown): string {
  if (typeof content === "string") return trunc(content, TOOL_OUTPUT_LIMIT);
  if (Array.isArray(content)) {
    return trunc(
      content
        .map((c) => {
          const text = c && typeof c === "object" ? (c as { text?: unknown }).text : undefined;
          return typeof text === "string" ? text : "";
        })
        .filter(Boolean)
        .join("\n"),
      TOOL_OUTPUT_LIMIT,
    );
  }
  return "";
}

export function createClaudeAdapter(config: Pick<Config, "CLAUDE_BIN" | "CLAUDE_PERMISSION_MODE">): BackendAdapter {
  return {
    id: "claude",
    buildCommand({ task, model, rolePrompt, allowedTools, options }) {
      return {
        bin: config.CLAUDE_BIN,
        args: [
          "-p",
          "--output-format", "stream-json",
          "--verbose",
          "--model", model,
          "--permission-mode", options.permissionMode ?? config.CLAUDE_PERMISSION_MODE,
          ...(rolePrompt ? ["--append-system-prompt", rolePrompt] : []),
          ...(allowedTools?.length ? ["--allowedTools", allowedTools.join(",")] : []),
          ...(options.resume ? ["--resume", options.resume] : []),
          ...(options.mcpConfigPath ? ["--mcp-config", options.mcpConfigPath, "--strict-mcp-config"] : []),
          "--", task,
        ],
      };
    },
    parseLine(line) {
      const text = line.trim();
      if (!text) return [];
      let msg: any;
      try {
        msg = JSON.parse(text);
      } catch {
        return [{ type: "raw", payload: { text: line } }];
      }
      if (!msg || typeof msg !== "object") return [{ type: "raw", payload: msg }];
      const out: ParsedEvent[] = [];
      switch (msg.type) {
        case "system":
          out.push({
            type: "system",
            payload: { subtype: msg.subtype, model: msg.model, cwd: msg.cwd, tools: msg.tools },
            sessionId: msg.session_id,
          });
          break;
        case "assistant":
          for (const b of Array.isArray(msg.message?.content) ? msg.message.content : []) {
            if (!b || typeof b !== "object") continue;
            if (b.type === "text") out.push({ type: "assistant_text", payload: { text: b.text } });
            else if (b.type === "tool_use")
              out.push({ type: "tool_use", payload: { id: b.id, name: b.name, input: b.input } });
          }
          break;
        case "user":
          for (const b of Array.isArray(msg.message?.content) ? msg.message.content : []) {
            if (b && typeof b === "object" && b.type === "tool_result")
              out.push({
                type: "tool_result",
                payload: { toolUseId: b.tool_use_id, content: toolResultText(b.content), isError: b.is_error === true },
              });
          }
          break;
        case "result":
          out.push({
            type: "result",
            payload: {
              subtype: msg.subtype,
              isError: msg.is_error,
              result: msg.result,
              durationMs: msg.duration_ms,
              costUsd: msg.total_cost_usd,
              numTurns: msg.num_turns,
            },
            sessionId: msg.session_id,
            final: {
              isError: msg.is_error === true || msg.subtype !== "success",
              summary: typeof msg.result === "string" ? trunc(msg.result, SUMMARY_LIMIT) : null,
            },
          });
          break;
        default:
          out.push({ type: "raw", payload: msg });
      }
      return out;
    },
  };
}
