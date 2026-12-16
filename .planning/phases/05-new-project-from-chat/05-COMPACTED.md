---
phase: 05-new-project-from-chat
compacted: 2026-12-16
original_summaries: [05-01-SUMMARY.md, 05-02-SUMMARY.md, 05-03-SUMMARY.md]
requirements_satisfied: [REQ-13, REQ-14, REQ-16]
---

# Phase 5: New Project from Chat — Compacted Summary

## Deliverables
- 05-01 Security hardening carried from Phase 4 (Complete)
- 05-02 New project from chat: gated spec, atomic scaffold, dispatch (Complete)
- 05-03 New-project and spec approval UI (Complete): apps/web/src/components/ApprovalCard.tsx, apps/web/src/components/SpecView.tsx, apps/web/src/pages/ProjectDetail.tsx

## Decisions
- 05-01: Left the existing implementation in the other five write-target files as it was, because it matched the plan.
- 05-02: I kept the existing implementation because it matched the plan.
- 05-03: The executed create_project result reads the project id from r.projectId (the 05-02 result shape). The name falls back to the payload name.
- 05-03: The new failure messages are matched on r.reason or r.error. Unknown reasons keep the old "Failed: ..." text.

## Conventions and Open Questions
- 05-01 convention: ChatManager's MCP_TOOLS allowlist must list any new MCP tool, or the orchestrator can't call it.
- 05-01 convention: The orchestrator reads approval results by id through get_approval, and no result text goes into the prompt.
- 05-02 convention: `commitSpec` in /home/user/triad-app/apps/server/src/projects/git.ts assumes the default branch is "main", with a shortcut comment. Revisit this if imported rep
- 05-02 convention: `ApprovalService.insert` casts the kind because `db/schema.ts`, which this plan could not touch, still types the column enum without `write_spec`. Add `write_sp

## Files Modified
| File | Change |
|------|--------|
| `apps/web/src/components/ApprovalCard.tsx` | 05-03: New-project and spec approval UI |
| `apps/web/src/components/SpecView.tsx` | 05-03: New-project and spec approval UI |
| `apps/web/src/pages/ProjectDetail.tsx` | 05-03: New-project and spec approval UI |

## Verification
- 05-01 (REQ-13): 5/5 verification commands passed
- 05-02 (REQ-13, REQ-14): 5/5 verification commands passed
- 05-03 (REQ-14, REQ-16): 2/2 verification commands passed

## Agents
- 05-01: engineering-security-engineer
- 05-02: engineering-backend-architect
- 05-03: engineering-frontend-developer

## Also Covered
- apps/server/src/approvals/merge.ts
- apps/server/src/chat/manager.ts
- apps/server/src/mcp/tools.ts
- apps/server/test/approvals.test.ts
- apps/server/test/chat.test.ts
- apps/server/test/mcp.test.ts
- packages/shared/src/approvals.ts
- packages/shared/src/projects.ts
- apps/server/src/projects/service.ts
- apps/server/src/approvals/service.ts
- apps/server/src/mcp/tools.ts
- apps/server/src/chat/manager.ts
- apps/server/src/personas/seed.ts
- apps/server/test/newproject.test.ts
- apps/server/test/projects.test.ts
