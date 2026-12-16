import { z } from "zod";
import { MODEL_PATTERN } from "./personas.ts";

export const RunStatus = z.enum(["queued", "running", "succeeded", "failed", "cancelled", "interrupted"]);
export type RunStatus = z.infer<typeof RunStatus>;

export const TERMINAL_STATUSES: readonly RunStatus[] = ["succeeded", "failed", "cancelled", "interrupted"];

export const AgentRunSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  personaId: z.string().nullable(),
  backend: z.enum(["claude", "codex"]),
  model: z.string(),
  task: z.string(),
  status: RunStatus,
  pid: z.number().int().nullable(),
  sessionId: z.string().nullable(),
  branch: z.string().nullable(),
  worktreePath: z.string().nullable(),
  exitCode: z.number().int().nullable(),
  summary: z.string().nullable(),
  createdAt: z.string().datetime(),
  startedAt: z.string().datetime().nullable(),
  endedAt: z.string().datetime().nullable(),
});

export const StartRunInput = z.object({
  task: z.string().min(1).max(20000),
  personaId: z.string().min(1).max(100),
  model: z.string().regex(MODEL_PATTERN).optional(),
});

export const RunEventType = z.enum([
  "system",
  "assistant_text",
  "tool_use",
  "tool_result",
  "result",
  "stderr",
  "raw",
  "status",
]);
export type RunEventType = z.infer<typeof RunEventType>;

export const RunEventSchema = z.object({
  runId: z.string().uuid(),
  seq: z.number().int().min(1),
  ts: z.string().datetime(),
  type: RunEventType,
  payload: z.unknown(),
});

export type AgentRun = z.infer<typeof AgentRunSchema>;
export type StartRunInput = z.infer<typeof StartRunInput>;
export type RunEvent = z.infer<typeof RunEventSchema>;

export type StreamMessage = { kind: "event"; event: RunEvent } | { kind: "status"; run: AgentRun };
