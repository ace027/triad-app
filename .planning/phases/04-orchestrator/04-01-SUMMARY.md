# Plan 04-01 Summary: Approvals, merge and chat data layer

## Result
**Status**: Complete with Warnings
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 9 | 4.06 | 13.059999999999999 | mandatory |
| engineering-senior-developer | — | 21 | 5 | 26 | heuristic |
| testing-qa-verification-specialist | — | 12 | 4.83 | 16.83 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Shared types, tables and migration (done)
- [x] Task 2: Approval service, merge and hardened diff (done)
- [x] Task 3: Approval tests (done)

## Files Modified
- `apps/server/drizzle/0004_flippant_joystick.sql`
- `apps/server/drizzle/meta/0004_snapshot.json`
- `apps/server/drizzle/meta/_journal.json`
- `apps/server/src/app.ts`
- `apps/server/src/approvals/merge.ts`
- `apps/server/src/approvals/routes.ts`
- `apps/server/src/approvals/service.ts`
- `apps/server/src/db/schema.ts`
- `apps/server/src/runs/routes.ts`
- `apps/server/src/runs/worktree.ts`
- `apps/server/test/approvals.test.ts`
- `packages/shared/src/approvals.ts`
- `packages/shared/src/chat.ts`
- `packages/shared/src/index.ts`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test` | 0 | PASS |
| `pnpm --filter @agenthub/server typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test -- approvals` | 0 | PASS |

## Key Decisions
- createMergeRequest is async and returns Promise<Approval>, because it runs git rev-parse.
- Stale pending approvals are set to expired in the database when they are read, with no onChange event.
- decide claims the row with an atomic UPDATE ... WHERE status='pending', so concurrent approves cannot both run.
- Merges run one at a time through a promise queue, because they change the main checkout.
- A merge failure that is not a conflict (no conflicting files and merge --abort fails) is thrown and the approval ends as failed with error "internal".
- create_project failures give result.error of name_taken, github_error, invalid or internal.
- The merge also passes core.hooksPath=/dev/null to push.
- Cleanup (worktree remove, branch -D) after a merge never fails the merge.

## Issues Encountered
- ApprovalService builds its own createService(db, config) instance, separate from the one in the project routes. The in-flight name guard is therefore not shared between a direct POST /api/projects and an approval running at the same moment. The unique name and slug checks in the database still apply.
- projects.spec now appears in project API responses as null, with no change to ProjectSchema.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | info | out-of-scope file | I edited apps/server/test/scheduler.test.ts, which is not in files_modified. | pending | INVALID: type "out-of-scope file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: One assertion expected worktreePath in the diff response, which this plan removes. I deleted that expectation and added not.toHaveProperty("worktreePath"). The full suite would fail without the change.

## Handoff Context
- **Key outputs**: apps/server/drizzle/0004_flippant_joystick.sql; apps/server/drizzle/meta/0004_snapshot.json; apps/server/drizzle/meta/_journal.json; apps/server/src/app.ts; apps/server/src/approvals/merge.ts; apps/server/src/approvals/routes.ts; apps/server/src/approvals/service.ts; apps/server/src/db/schema.ts; apps/server/src/runs/routes.ts; apps/server/src/runs/worktree.ts; apps/server/test/approvals.test.ts; packages/shared/src/approvals.ts; packages/shared/src/chat.ts; packages/shared/src/index.ts
- **Decisions made**: createMergeRequest is async and returns Promise<Approval>, because it runs git rev-parse.; Stale pending approvals are set to expired in the database when they are read, with no onChange event.; decide claims the row with an atomic UPDATE ... WHERE status='pending', so concurrent approves cannot both run.; Merges run one at a time through a promise queue, because they change the main checkout.; A merge failure that is not a conflict (no conflicting files and merge --abort fails) is thrown and the approval ends as failed with error "internal".; create_project failures give result.error of name_taken, github_error, invalid or internal.; The merge also passes core.hooksPath=/dev/null to push.; Cleanup (worktree remove, branch -D) after a merge never fails the merge.
- **Open questions**: (none)
- **Conventions established**: app.approvals exposes createMergeRequest(runId, chatId), createProjectRequest({name, description}, chatId), list, get, decide, onDecided and onChange.; ApprovalError(statusCode, code) is exported from /home/user/triad-app/apps/server/src/approvals/service.ts. Routes outside approvalRoutes must handle it themselves, as runRoutes now does.; git(config, args) is exported from /home/user/triad-app/apps/server/src/runs/worktree.ts and always passes core.fsmonitor=false.; The tables chats, chatMessages, approvals and mcpCalls are in db/schema.ts. agentRuns.originChatId is nullable and RunManager does not set it yet (plan 02).; apps/server/test/fixtures/fake-gh.sh already existed and I left it unchanged. The merge push path is untested because GITHUB_ENABLED is false in tests.

## Requirements Covered
- REQ-13

## Token Usage
12 requests, 619785 input tokens (562822 cached), 17833 output tokens, $0.4333
