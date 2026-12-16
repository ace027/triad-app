# Plan 03-03 Summary: Worktrees, scheduler and diff API

## Result
**Status**: Complete
**Wave**: 2
**Agent**: engineering-backend-architect
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 8 | 4.08 | 12.08 | mandatory |
| engineering-senior-developer | — | 17 | 5 | 22 | heuristic |
| testing-qa-verification-specialist | — | 15 | 5 | 20 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Worktree helpers (done)
- [x] Task 2: Scheduler and worktree runs in RunManager (done)
- [x] Task 3: Tests for worktrees and caps (done)

## Files Modified
- `apps/server/src/app.ts`
- `apps/server/src/runs/manager.ts`
- `apps/server/src/runs/routes.ts`
- `apps/server/src/runs/worktree.ts`
- `apps/server/test/fixtures/fake-claude.sh`
- `apps/server/test/runs.test.ts`
- `apps/server/test/scheduler.test.ts`
- `packages/shared/src/runs.ts`

## Verification Results
3/3 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test` | 0 | PASS |
| `pnpm --filter @agenthub/server typecheck` | 0 | PASS |

## Key Decisions
- The run env is allowlisted, so the fake-claude modes travel in the task string (write:<file>, sleep:<secs>, pwd:<outfile>). The FAKE_CLAUDE_* env vars from the plan could not reach the child.
- queuePosition is 1-based FIFO among queued runs, and null when the run is not queued.
- The diff base is the repo's current branch at request time, because it is not stored per run. The code has a shortcut comment.
- shutdown() sets a closing flag that stops pump(). A run still creating its worktree becomes interrupted.
- A commit failure is emitted as a stderr event and does not change the run's status.

## Issues Encountered
(none)

## Escalations
(none)

## Handoff Context
- **Key outputs**: apps/server/src/app.ts; apps/server/src/runs/manager.ts; apps/server/src/runs/routes.ts; apps/server/src/runs/worktree.ts; apps/server/test/fixtures/fake-claude.sh; apps/server/test/runs.test.ts; apps/server/test/scheduler.test.ts; packages/shared/src/runs.ts
- **Decisions made**: The run env is allowlisted, so the fake-claude modes travel in the task string (write:<file>, sleep:<secs>, pwd:<outfile>). The FAKE_CLAUDE_* env vars from the plan could not reach the child.; queuePosition is 1-based FIFO among queued runs, and null when the run is not queued.; The diff base is the repo's current branch at request time, because it is not stored per run. The code has a shortcut comment.; shutdown() sets a closing flag that stops pump(). A run still creating its worktree becomes interrupted.; A commit failure is emitted as a stderr event and does not change the run's status.
- **Open questions**: (none)
- **Conventions established**: RunManager.pump() and queuePosition(id) are public. GET /api/runs/:id returns {...run, queuePosition}. GET /api/runs/:id/diff returns {branch, base, worktreePath, stat, patch, truncated}, or 404 when the run has no branch.; Worktrees and branches are kept after a run ends. Phase 4 must merge them and clean them up.; Starting a run needs a personaId. An unknown persona gives 404 persona_not_found. The orchestrator persona gives 400 orchestrator_persona.

## Requirements Covered
- REQ-09
- REQ-10
- REQ-16

## Token Usage
15 requests, 878988 input tokens (812749 cached), 20257 output tokens, $0.5307
