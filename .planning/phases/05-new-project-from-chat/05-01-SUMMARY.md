# Plan 05-01 Summary: Security hardening carried from Phase 4

## Result
**Status**: Partial
**Wave**: 1
**Agent**: engineering-security-engineer
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-security-engineer | — | 8 | 0 | 8 | mandatory |
| engineering-senior-developer | — | 17 | 5 | 22 | heuristic |
| testing-qa-verification-specialist | — | 17 | 4.75 | 21.75 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Merge preflight and git isolation (done)
- [x] Task 2: Orchestrator tools and safe auto-continue (done)
- [x] Task 3: get_approval tool (done)

## Files Modified
- `apps/server/src/approvals/merge.ts`
- `apps/server/src/chat/manager.ts`
- `apps/server/src/mcp/tools.ts`
- `apps/server/test/approvals.test.ts`
- `apps/server/test/chat.test.ts`
- `apps/server/test/mcp.test.ts`

## Verification Results
5/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test` | 0 | PASS |
| `pnpm --filter @agenthub/server test -- approvals` | 0 | PASS |
| `pnpm --filter @agenthub/server test -- chat` | 0 | PASS |
| `pnpm --filter @agenthub/server test -- mcp` | 0 | PASS |

## Key Decisions
- merge.ts runs git through its own execFile wrapper. The shared git() helper in runs/worktree.ts takes no env, and I may not edit that file.
- The unsafe-config check runs first, because even `git status` can run clean filters.
- Tests assert the new reasons by calling mergeRunBranch directly, because service.ts hides them.

## Issues Encountered
- The merge-preflight reasons reach the approval result as a generic conflict, as described in the summary. I did not touch service.ts.

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope file | Update apps/server/src/approvals/service.ts execute() to map base_changed to expired (like branch_changed), and dirty_tree and unsafe_repo_config to failed with {reason}. Alternatively, approve a follow-up plan or task to do it. | pending | INVALID: type "out-of-scope file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |

- #1 context: The service maps any reason other than branch_changed to `{reason:"conflict", files}`, so the user and orchestrator see "conflict" with no files for the three new refusals. No security bypass: the merge is refused. This is a clarity gap only. The old approvals test expecting expired/branch_changed after a checkout switch was replaced by a direct mergeRunBranch test for this reason.

## Handoff Context
- **Key outputs**: apps/server/src/approvals/merge.ts; apps/server/src/chat/manager.ts; apps/server/src/mcp/tools.ts; apps/server/test/approvals.test.ts; apps/server/test/chat.test.ts; apps/server/test/mcp.test.ts
- **Decisions made**: merge.ts runs git through its own execFile wrapper. The shared git() helper in runs/worktree.ts takes no env, and I may not edit that file.; The unsafe-config check runs first, because even `git status` can run clean filters.; Tests assert the new reasons by calling mergeRunBranch directly, because service.ts hides them.
- **Open questions**: (none)
- **Conventions established**: Phase 5 prompts must not depend on result text in argv. The orchestrator reads outcomes with get_approval.; The approval result shape for create_project is unchanged here. Plan 05-02 adds {projectId, firstTasks}.

## Requirements Covered
- REQ-13

## Token Usage
16 requests, 812156 input tokens (752923 cached), 11346 output tokens, $0.4121
