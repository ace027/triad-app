import type { BackendAdapter, ParsedEvent } from "@agenthub/shared";
import type { Config } from "../config.ts";

import { SUMMARY_LIMIT, TOOL_OUTPUT_LIMIT, trunc } from "./util.ts";

export function createCodexAdapter(config: Pick<Config, "CODEX_BIN" | "CODEX_SANDBOX">): BackendAdapter {
  return {
    id: "codex",
    buildCommand({ task, model, cwd, rolePrompt, options }) {
      const prompt = rolePrompt ? `${rolePrompt}\n\n---\n\n${task}` : task;
      return {
        bin: config.CODEX_BIN,
        args: ["exec", "--json", "--model", model, "--sandbox", options.sandbox ?? config.CODEX_SANDBOX, "--cd", cwd, "--", prompt],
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
      switch (msg.type) {
        case "thread.started":
          return [{ type: "system", payload: { subtype: "thread.started", threadId: msg.thread_id }, sessionId: msg.thread_id }];
        case "turn.started":
          return [{ type: "system", payload: { subtype: "turn.started" } }];
        case "item.started":
        case "item.updated":
          return [];
        case "item.completed":
          return parseItem(msg.item);
        case "turn.completed":
          return [{
            type: "result",
            payload: { isError: false, usage: msg.usage },
            final: { isError: false, summary: null },
          }];
        case "turn.failed": {
          const message = typeof msg.error?.message === "string" ? msg.error.message : "turn failed";
          return [{
            type: "result",
            payload: { isError: true, error: message },
            final: { isError: true, summary: trunc(message, SUMMARY_LIMIT) },
          }];
        }
        case "error":
          return [{ type: "stderr", payload: { text: String(msg.message ?? "") } }];
        default:
          return [{ type: "raw", payload: msg }];
      }
    },
  };
}

function parseItem(item: any): ParsedEvent[] {
  if (!item || typeof item !== "object") return [{ type: "raw", payload: item }];
  switch (item.type) {
    case "agent_message":
      return [{ type: "assistant_text", payload: { text: item.text } }];
    case "reasoning":
      return [];
    case "command_execution":
      return [
        { type: "tool_use", payload: { id: item.id, name: "shell", input: { command: item.command } } },
        {
          type: "tool_result",
          payload: { toolUseId: item.id, content: trunc(String(item.aggregated_output ?? ""), TOOL_OUTPUT_LIMIT), isError: item.exit_code !== 0 },
        },
      ];
    case "file_change":
      return [{ type: "tool_use", payload: { id: item.id, name: "file_change", input: { changes: item.changes } } }];
    case "mcp_tool_call":
      return [
        { type: "tool_use", payload: { id: item.id, name: `${item.server}/${item.tool}`, input: item.arguments } },
        {
          type: "tool_result",
          payload: {
            toolUseId: item.id,
            content: trunc(JSON.stringify(item.result ?? item.error ?? ""), TOOL_OUTPUT_LIMIT),
            isError: item.status === "failed" || item.error != null,
          },
        },
      ];
    default:
      return [{ type: "raw", payload: item }];
  }
}
