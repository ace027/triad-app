# Phase 5: New Project from Chat — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-16
**Checks**: 10/10 passed
**Files changed**: `apps/server/src/approvals/service.ts`, `apps/server/test/approvals.test.ts`, `apps/web/src/components/ApprovalCard.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `apps/server/src/approvals/service.ts` | engineering-backend-architect | fix applied | recover() in the approvals service now settles `create_project` and `write_spec` rows left `approved` with no result. - `create_project`: looks up the project by `payload.name`. If it exists, the row becomes `executed` with `{projectId, slug, githubUrl, firstTasks, recovered: true}`. - `write_spec`: compares `projects.spec` to `payload.markdown`. If they match, the row becomes `executed` with `{projectId, committed: true, recovered: true}`. - Anything else still falls through to the old behaviour: `merge_result` is checked for an ancestor commit, otherwise `failed: interrupted`. |
| F-006 | major | `apps/web/src/components/ApprovalCard.tsx` | engineering-frontend-developer | fix applied | Renamed the `FAILURES` key in `ApprovalCard.tsx` from `github_failed` to `github_error`. This matches what `ApprovalService.execute` returns at service.ts:205, so the friendly GitHub message now shows. `tsc --noEmit` on apps/web passes. |

## Cycle 2

**Date**: 2026-12-16
**Checks**: 10/10 passed
**Files changed**: `apps/server/src/approvals/service.ts`, `apps/server/test/approvals.test.ts`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `apps/server/src/approvals/service.ts` | engineering-backend-architect | fix applied | F-001: recover() now falls back to `git show HEAD:SPEC.md` when projects.spec is stale. If it matches p.markdown, recover() updates projects.spec and finishes the row as executed. F-010: added tests for a write_spec approve, the project_not_found 404, a failed commit, a github_error mapping and firstTasks in the result. |
| F-010 | major | `apps/server/test/approvals.test.ts` | engineering-backend-architect | fix applied | F-001: recover() now falls back to `git show HEAD:SPEC.md` when projects.spec is stale. If it matches p.markdown, recover() updates projects.spec and finishes the row as executed. F-010: added tests for a write_spec approve, the project_not_found 404, a failed commit, a github_error mapping and firstTasks in the result. |
