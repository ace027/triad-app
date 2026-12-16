import { z } from "zod";

export const ApprovalKind = z.enum(["create_project", "merge_result"]);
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
