import { z } from "zod";

export const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:\-\[\]]{0,99}$/;
const TOOL_PATTERN = /^[A-Za-z0-9_*:()\- .\/]{1,100}$/;

export const PersonaSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(60),
  rolePrompt: z.string().max(20000),
  backend: z.enum(["claude", "codex"]),
  model: z.string().regex(MODEL_PATTERN),
  allowedTools: z.array(z.string().regex(TOOL_PATTERN)).max(50),
  maxParallel: z.number().int().min(1).max(16),
  isOrchestrator: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const CreatePersonaInput = PersonaSchema.omit({ id: true, createdAt: true, updatedAt: true }).extend({
  allowedTools: PersonaSchema.shape.allowedTools.default([]),
  maxParallel: PersonaSchema.shape.maxParallel.default(1),
  isOrchestrator: z.boolean().default(false),
});

export const UpdatePersonaInput = PersonaSchema.omit({ id: true, createdAt: true, updatedAt: true }).partial();

export type Persona = z.infer<typeof PersonaSchema>;
export type CreatePersonaInput = z.infer<typeof CreatePersonaInput>;
export type UpdatePersonaInput = z.infer<typeof UpdatePersonaInput>;
