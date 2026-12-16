import { z } from "zod";
import { CreateProjectInput } from "./projects.ts";

export const ApprovalKind = z.enum(["create_project", "merge_result", "write_spec"]);
export type ApprovalKind = z.infer<typeof ApprovalKind>;

export const ApprovalStatus = z.enum(["pending", "approved", "rejected", "expired", "executed", "failed"]);
export type ApprovalStatus = z.infer<typeof ApprovalStatus>;

export const ApprovalSchema = z.object({
  id: z.string().uuid(),
  kind: ApprovalKind,
  chatId: z.string().nullable(),
  payload: z.unknown(),
  status: ApprovalStatus,
  result: z.unknown().nullable(),
  createdAt: z.string().datetime(),
  decidedAt: z.string().datetime().nullable(),
});
export type Approval = z.infer<typeof ApprovalSchema>;

export const FirstTask = z.object({ persona: z.string().min(1).max(100), task: z.string().min(1).max(20000) });
export type FirstTask = z.infer<typeof FirstTask>;

/** What a caller may ask for; the approval payload adds slug and visibility. */
export const CreateProjectRequestInput = CreateProjectInput.extend({
  stack: z.string().max(80).nullish(),
  spec: z.string().max(50000).nullish(),
  firstTasks: z.array(FirstTask).max(10).optional(),
});
export type CreateProjectRequestInput = z.infer<typeof CreateProjectRequestInput>;

export type CreateProjectPayload = {
  name: string;
  description: string;
  slug: string;
  visibility: "private";
  stack: string | null;
  spec: string | null;
  firstTasks: FirstTask[];
};
export type WriteSpecPayload = { projectId: string; projectName: string; markdown: string };
