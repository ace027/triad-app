import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getAdapter } from "../src/adapters/index.ts";
import { loadConfig } from "../src/config.ts";

const config = loadConfig({ AUTH_PASSWORD_HASH: "x", SESSION_SECRET: "s".repeat(32) });
const adapter = getAdapter("claude", config);
const lines = readFileSync(new URL("./fixtures/claude-stream.jsonl", import.meta.url), "utf8").split("\n");

describe("claude adapter", () => {
  it("builds exact args", () => {
    expect(adapter.buildCommand({ task: "t", model: "m", cwd: "/x", options: {} })).toEqual({
      bin: "claude",
      args: ["-p", "--output-format", "stream-json", "--verbose", "--model", "m", "--permission-mode", "acceptEdits", "--", "t"],
    });
    expect(adapter.buildCommand({ task: "t", model: "m", cwd: "/x", options: { permissionMode: "plan" } }).args.at(-3)).toBe("plan");
  });

  it("maps fixture lines", () => {
    const [sys] = adapter.parseLine(lines[0]);
    expect(sys).toMatchObject({ type: "system", sessionId: "sess-1", payload: { subtype: "init", model: "claude-sonnet-4-5", cwd: "/work" } });
    expect(adapter.parseLine(lines[1]).map((e) => e.type)).toEqual(["assistant_text", "tool_use"]);
    expect(adapter.parseLine(lines[1])[1].payload).toMatchObject({ id: "tu_1", name: "Write" });
    expect(adapter.parseLine(lines[2])[0]).toMatchObject({
      type: "tool_result",
      payload: { toolUseId: "tu_1", content: "File created", isError: false },
    });
    expect(adapter.parseLine(lines[3])[0]).toMatchObject({ type: "assistant_text", payload: { text: "Done." } });
    expect(adapter.parseLine(lines[4])[0]).toMatchObject({
      type: "result",
      sessionId: "sess-1",
      final: { isError: false, summary: "Created a.txt" },
      payload: { durationMs: 1234, costUsd: 0.01, numTurns: 2 },
    });
  });

  it("handles empty, malformed and unknown lines", () => {
    expect(adapter.parseLine("   ")).toEqual([]);
    expect(adapter.parseLine("not json")).toEqual([{ type: "raw", payload: { text: "not json" } }]);
    expect(adapter.parseLine('{"type":"weird"}')[0]).toMatchObject({ type: "raw", payload: { type: "weird" } });
  });

  it("flags error results and joins array tool content", () => {
    const err = adapter.parseLine('{"type":"result","subtype":"error_max_turns","is_error":false}')[0];
    expect(err.final).toEqual({ isError: true, summary: null });
    const isErr = adapter.parseLine('{"type":"result","subtype":"success","is_error":true,"result":"boom"}')[0];
    expect(isErr.final).toEqual({ isError: true, summary: "boom" });
    const tr = adapter.parseLine('{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"a","is_error":true,"content":[{"type":"text","text":"x"},{"type":"text","text":"y"}]}]}}')[0];
    expect(tr.payload).toEqual({ toolUseId: "a", content: "x\ny", isError: true });
  });

  it("adds role prompt and allowed tools only when set", () => {
    const a = adapter.buildCommand({ task: "t", model: "m", cwd: "/x", rolePrompt: "be Bob", allowedTools: ["Read", "Bash(ls)"], options: {} }).args;
    expect(a.join("|")).toContain("--append-system-prompt|be Bob|--allowedTools|Read,Bash(ls)|--|t");
    const b = adapter.buildCommand({ task: "t", model: "m", cwd: "/x", rolePrompt: "", allowedTools: [], options: {} }).args;
    expect(b).not.toContain("--append-system-prompt");
    expect(b).not.toContain("--allowedTools");
  });

  it("adds resume and mcp config only when set", () => {
    const a = adapter.buildCommand({ task: "t", model: "m", cwd: "/x", options: { resume: "s1", mcpConfigPath: "/c.json" } }).args;
    expect(a.join("|")).toContain("--resume|s1|--mcp-config|/c.json|--strict-mcp-config|--|t");
    const b = adapter.buildCommand({ task: "t", model: "m", cwd: "/x", options: {} }).args.join("|");
    expect(b).not.toMatch(/--resume|--mcp-config|--strict-mcp-config/);
  });

  it("throws for unknown adapters", () => {
    expect(() => getAdapter("nope", config)).toThrow();
  });
  it("puts a dash-leading task after --", () => {
    const args = adapter.buildCommand({ task: "--x", model: "m", cwd: "/x", options: {} }).args;
    expect(args.slice(-2)).toEqual(["--", "--x"]);
  });
});
