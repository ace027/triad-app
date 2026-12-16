import type { RunEventType } from "./runs.ts";

export interface ParsedEvent {
  type: RunEventType;
  payload: unknown;
  sessionId?: string;
  final?: { isError: boolean; summary: string | null };
}

export interface BackendAdapter {
  id: "claude" | "codex";
  buildCommand(input: {
    task: string;
    model: string;
    cwd: string;
    rolePrompt?: string;
    allowedTools?: string[];
    options: Record<string, string>;
  }): { bin: string; args: string[] };
  parseLine(line: string): ParsedEvent[];
}
