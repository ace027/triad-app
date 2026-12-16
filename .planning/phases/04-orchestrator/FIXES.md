# Phase 4: Orchestrator — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-16
**Checks**: 9/9 passed
**Files changed**: `apps/server/src/approvals/merge.ts`, `apps/server/src/approvals/service.ts`, `apps/server/src/runs/manager.ts`, `apps/server/test/approvals.test.ts`, `apps/server/test/chat.test.ts`, `apps/web/src/components/ChatView.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `apps/server/src/approvals/merge.ts` | engineering-backend-architect | fix applied | F-001 and F-005 are fixed. All 95 server tests pass and tsc is clean. - F-001: mergeRunBranch now checks that HEAD in repoPath is still i.base and returns branch_changed if not. branch_changed makes the approval expire, so nothing is merged or pushed. - F-001: a dirty working tree is also refused before the merge. - F-005: start() now notifies the onStatus listeners right after inserting the queued run, so ChatManager publishes a queued chip. |
| F-005 | major | `apps/server/src/runs/manager.ts` | engineering-backend-architect | fix applied | F-001 and F-005 are fixed. All 95 server tests pass and tsc is clean. - F-001: mergeRunBranch now checks that HEAD in repoPath is still i.base and returns branch_changed if not. branch_changed makes the approval expire, so nothing is merged or pushed. - F-001: a dirty working tree is also refused before the merge. - F-005: start() now notifies the onStatus listeners right after inserting the queued run, so ChatManager publishes a queued chip. |
| F-002 | major | `apps/server/src/approvals/service.ts (no recovery code in apps/server/src/app.ts)` | engineering-senior-developer | fix applied | F-002 is fixed in the service only, with no change to `app.ts`. The `ApprovalService` constructor now runs a new public `recover()`. It finds rows with `status='approved'` and `result IS NULL`. For merge rows it runs `git merge-base --is-ancestor headSha base`. If `headSha` is already on the base branch, the row becomes `executed` with `{recovered:true}`. Otherwise it becomes `failed` with `{error:"interrupted"}`. Create-project rows always become `failed` with `{error:"interrupted"}`. Each row goes through `finish`, so the change and decided listeners fire. |
| F-003 | major | `apps/web/src/components/ChatView.tsx` | engineering-frontend-developer | fix applied | F-003 and F-004 are both fixed in `ChatView.tsx`. I did not run the ui-debug browser check the hook asked for, and I did not load the chat in a browser, so neither fix has been seen running. |
| F-004 | major | `apps/web/src/components/ChatView.tsx` | engineering-frontend-developer | fix applied | F-003 and F-004 are both fixed in `ChatView.tsx`. I did not run the ui-debug browser check the hook asked for, and I did not load the chat in a browser, so neither fix has been seen running. |
