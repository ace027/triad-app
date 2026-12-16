import { z } from "zod";
import { ApprovalSchema } from "./approvals.ts";
import { AgentRunSchema } from "./runs.ts";

export const ChatSchema = z.object({
  id: z.string(),
  projectId: z.string().nullable(),
  sessionId: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Chat = z.infer<typeof ChatSchema>;

export const ChatMessageSchema = z.object({
  id: z.string(),
  chatId: z.string(),
  seq: z.number().int().min(1),
  role: z.enum(["user", "assistant", "tool", "system"]),
  content: z.string(),
  meta: z.unknown().nullable(),
  ts: z.string().datetime(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const SendMessageInput = z.object({ content: z.string().min(1).max(20000) });
export type SendMessageInput = z.infer<typeof SendMessageInput>;

export type ChatStreamMessage =
  | { kind: "message"; message: ChatMessage }
  | { kind: "turn"; active: boolean }
  | { kind: "approval"; approval: z.infer<typeof ApprovalSchema> }
  | { kind: "run"; run: z.infer<typeof AgentRunSchema> };
