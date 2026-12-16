import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getAdapter } from "../src/adapters/index.ts";
import { loadConfig } from "../src/config.ts";

const config = loadConfig({ AUTH_PASSWORD_HASH: "x", SESSION_SECRET: "s".repeat(32) });
const adapter = getAdapter("codex", config);
const read = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8").split("\n");
const lines = read("codex-stream.jsonl");
const parseAll = (a: typeof adapter, ls: string[]) => ls.flatMap((l) => a.parseLine(l));

describe("codex adapter", () => {
  it("builds exact args", () => {
    expect(adapter.buildCommand({ task: "t", model: "m", cwd: "/x", options: {} })).toEqual({
      bin: "codex",
      args: ["exec", "--json", "--model", "m", "--sandbox", "workspace-write", "--cd", "/x", "--", "t"],
    });
    const c = adapter.buildCommand({ task: "t", model: "m", cwd: "/x", rolePrompt: "role", allowedTools: ["Read"], options: { sandbox: "read-only" } });
    expect(c.args).toContain("read-only");
    expect(c.args.at(-1)).toBe("role\n\n---\n\nt");
    expect(c.args).not.toContain("Read");
    const dash = adapter.buildCommand({ task: "--help", model: "m", cwd: "/x", options: {} });
    expect(dash.args.slice(-2)).toEqual(["--", "--help"]);
  });

  it("maps fixture lines", () => {
    expect(adapter.parseLine(lines[0])[0]).toMatchObject({ type: "system", sessionId: "th-1" });
    expect(adapter.parseLine(lines[1])[0].type).toBe("system");
    expect(adapter.parseLine(lines[2])).toEqual([]);
    expect(adapter.parseLine(lines[3])).toMatchObject([
      { type: "tool_use", payload: { id: "item_1", name: "shell", input: { command: "bash -lc ls" } } },
      { type: "tool_result", payload: { toolUseId: "item_1", content: "a.txt\n", isError: false } },
    ]);
    expect(adapter.parseLine(lines[4])[0]).toMatchObject({ type: "tool_use", payload: { name: "file_change", input: { changes: [{ path: "a.txt" }] } } });
    expect(adapter.parseLine(lines[5])[0]).toMatchObject({ type: "assistant_text", payload: { text: "Created a.txt" } });
    expect(adapter.parseLine(lines[6])[0]).toMatchObject({ type: "result", final: { isError: false, summary: null }, payload: { usage: { output_tokens: 20 } } });
  });

  it("maps failures, errors and other items", () => {
    expect(adapter.parseLine('{"type":"turn.failed","error":{"message":"rate limited"}}')[0]).toMatchObject({
      type: "result",
      final: { isError: true, summary: "rate limited" },
    });
    expect(adapter.parseLine('{"type":"error","message":"boom"}')).toEqual([{ type: "stderr", payload: { text: "boom" } }]);
    expect(adapter.parseLine('{"type":"item.completed","item":{"id":"i","type":"command_execution","command":"x","aggregated_output":"no","exit_code":1}}')[1]).toMatchObject({
      type: "tool_result",
      payload: { isError: true },
    });
    expect(adapter.parseLine('{"type":"item.started","item":{"id":"i","type":"command_execution"}}')).toEqual([]);
    expect(adapter.parseLine('{"type":"item.updated","item":{"id":"i","type":"todo_list"}}')).toEqual([]);
    const mcp = adapter.parseLine('{"type":"item.completed","item":{"id":"m","type":"mcp_tool_call","server":"srv","tool":"go","arguments":{"a":1},"status":"completed","result":{"ok":true}}}');
    expect(mcp).toMatchObject([
      { type: "tool_use", payload: { name: "srv/go", input: { a: 1 } } },
      { type: "tool_result", payload: { toolUseId: "m", isError: false } },
    ]);
    expect(adapter.parseLine('{"type":"item.completed","item":{"id":"w","type":"web_search"}}')[0].type).toBe("raw");
    expect(adapter.parseLine("   ")).toEqual([]);
    expect(adapter.parseLine("not json")).toEqual([{ type: "raw", payload: { text: "not json" } }]);
  });

  it("matches claude event types and ends with one final result", () => {
    const claude = getAdapter("claude", config);
    const c = parseAll(claude, read("claude-stream.jsonl"));
    const x = parseAll(adapter, lines);
    const claudeTypes = new Set(c.map((e) => e.type));
    for (const e of x) expect(claudeTypes.has(e.type)).toBe(true);
    for (const evs of [c, x]) {
      const results = evs.filter((e) => e.type === "result");
      expect(results).toHaveLength(1);
      expect(results[0].final).toBeDefined();
    }
  });
});
