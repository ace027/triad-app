# Plan 01-02 Summary: Projects API with git and GitHub remote

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-backend-architect
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 8 | 0 | 8 | mandatory |
| engineering-senior-developer | — | 17 | 0 | 17 | heuristic |
| engineering-infrastructure-devops | — | 15 | 0 | 15 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Slug and git/gh service (done)
- [x] Task 2: Project service and routes (done)
- [x] Task 3: Projects tests (done)

## Files Modified
- `apps/server/src/app.ts`
- `apps/server/src/projects/git.ts`
- `apps/server/src/projects/routes.ts`
- `apps/server/src/projects/service.ts`
- `apps/server/src/projects/slug.ts`
- `apps/server/test/fixtures/fake-gh.sh`
- `apps/server/test/projects.test.ts`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test` | 0 | PASS |
| `pnpm --filter @agenthub/server typecheck` | 0 | PASS |
| `test -x apps/server/test/fixtures/fake-gh.sh` | 0 | PASS |

## Key Decisions
- The service takes the raw request body and validates it with the shared zod schemas. It throws InvalidError, SlugTakenError or GithubError, and routes.ts maps those to 400, 409 and 502.
- gh stderr is passed back as the 502 `detail`.
- The folder is removed on any failure after the pre-checks, so an existing folder is never deleted.
- If the owner is empty, gh is called with the bare slug. With an owner it gets owner/slug.

## Issues Encountered
- Root `pnpm typecheck` fails because apps/web has no installed dependencies. Running `pnpm install` should fix it.

## Escalations
(none)

## Handoff Context
- **Key outputs**: apps/server/src/app.ts; apps/server/src/projects/git.ts; apps/server/src/projects/routes.ts; apps/server/src/projects/service.ts; apps/server/src/projects/slug.ts; apps/server/test/fixtures/fake-gh.sh; apps/server/test/projects.test.ts
- **Decisions made**: The service takes the raw request body and validates it with the shared zod schemas. It throws InvalidError, SlugTakenError or GithubError, and routes.ts maps those to 400, 409 and 502.; gh stderr is passed back as the 502 `detail`.; The folder is removed on any failure after the pre-checks, so an existing folder is never deleted.; If the owner is empty, gh is called with the bare slug. With an owner it gets owner/slug.
- **Open questions**: (none)
- **Conventions established**: Use `createService(db, config)` from apps/server/src/projects/service.ts.; Tests set FAKE_GH_LOG and FAKE_GH_EXIT in process.env, then pass GH_BIN=<fake-gh.sh path> to makeApp.; The DELETE response is {deleted, repoPath, githubUrl, note}. It never removes files.

## Requirements Covered
- REQ-03
- REQ-04

## Token Usage
6 requests, 207992 input tokens (175337 cached), 8489 output tokens, $0.2016
