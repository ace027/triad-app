# Plan 02-02 Summary: RunManager, run API and WebSocket stream

## Result
**Status**: Complete
**Wave**: 2
**Agent**: engineering-backend-architect
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 12 | 3.67 | 15.67 | mandatory |
| engineering-infrastructure-devops | — | 19 | 4.25 | 23.25 | heuristic |
| engineering-senior-developer | — | 21 | 0 | 21 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: RunManager (done)
- [x] Task 2: Routes and WebSocket stream (done)
- [x] Task 3: Run engine tests with a fake claude (done)

## Files Modified
- `apps/server/package.json`
- `apps/server/src/app.ts`
- `apps/server/src/runs/manager.ts`
- `apps/server/src/runs/routes.ts`
- `apps/server/src/runs/stream.ts`
- `apps/server/test/fixtures/fake-claude.sh`
- `apps/server/test/helpers.ts`
- `apps/server/test/runs.test.ts`
- `pnpm-lock.yaml`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test` | 0 | PASS |
| `pnpm --filter @agenthub/server typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test -- runs` | 0 | PASS |

## Key Decisions
- The fake CLI takes its mode from the task text (`<mode>` or `<mode>:<arg>`), because the env allowlist blocks `FAKE_CLAUDE_MODE` and `FAKE_CLAUDE_ENV_OUT`. The plan's env-var mechanism could not reach the child.
- `shutdown()` stops live runs with SIGTERM and then SIGKILL after the grace period, and marks them `interrupted` (not cancelled or failed).
- A spawn failure such as ENOENT goes through the normal close path: a stderr event, then `failed` with `exitCode` null.
- Status events (`status`) only get a seq when the run is live. Reconcile only updates the row and adds no event.
- Error responses are `{error: code, issues?}` with 400, 404 and 409 mapped from RunError.
- The "process group is gone" test accepts zombie-only members, because this sandbox has no init to reap orphans.

## Issues Encountered
- none. `git status` also shows modified files outside my scope (`apps/web/*`, `docker-compose.yml`, `projects/routes.ts`, `projects/git.ts`, `.env.example`, `README.md`). I did not touch them. They look like the parallel plans' work or earlier edits.

## Escalations
(none)

## Handoff Context
- **Key outputs**: apps/server/package.json; apps/server/src/app.ts; apps/server/src/runs/manager.ts; apps/server/src/runs/routes.ts; apps/server/src/runs/stream.ts; apps/server/test/fixtures/fake-claude.sh; apps/server/test/helpers.ts; apps/server/test/runs.test.ts; pnpm-lock.yaml
- **Decisions made**: The fake CLI takes its mode from the task text (`<mode>` or `<mode>:<arg>`), because the env allowlist blocks `FAKE_CLAUDE_MODE` and `FAKE_CLAUDE_ENV_OUT`. The plan's env-var mechanism could not reach the child.; `shutdown()` stops live runs with SIGTERM and then SIGKILL after the grace period, and marks them `interrupted` (not cancelled or failed).; A spawn failure such as ENOENT goes through the normal close path: a stderr event, then `failed` with `exitCode` null.; Status events (`status`) only get a seq when the run is live. Reconcile only updates the row and adds no event.; Error responses are `{error: code, issues?}` with 400, 404 and 409 mapped from RunError.; The "process group is gone" test accepts zombie-only members, because this sandbox has no init to reap orphans.
- **Open questions**: (none)
- **Conventions established**: `app.runs` exposes `start`, `cancel`, `get`, `list`, `events` and `subscribe`. `RunError(statusCode, code)` is the error type.; WS messages are `StreamMessage` JSON. The first message is always `{kind:'status'}`. The socket closes with 1000 after the terminal status and with 4404 for an unknown run. A malformed `since` closes with 4400.; Tests can attach a message listener early with `app.injectWS(path, {headers}, {onInit})`, since the replay is sent immediately on connect.

## Requirements Covered
- REQ-05
- REQ-06

## Token Usage
13 requests, 669743 input tokens (612900 cached), 22218 output tokens, $0.4869
