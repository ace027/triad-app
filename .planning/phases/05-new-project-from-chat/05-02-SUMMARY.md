# Plan 05-02 Summary: New project from chat: gated spec, atomic scaffold, dispatch

## Result
**Status**: Partial
**Wave**: 2
**Agent**: engineering-backend-architect
**Completed**: 2026-12-16
**Failure Class**: BLOCKER — $ pnpm --filter @agenthub/server test (exit 1)

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 9 | 3.91 | 12.91 | mandatory |
| engineering-senior-developer | — | 24 | 5 | 29 | heuristic |
| testing-qa-verification-specialist | — | 14 | 4.75 | 18.75 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Atomic scaffold in the projects service (done)
- [x] Task 2: Gated create_project and write_spec (done)
- [x] Task 3: Orchestrator guide and end-to-end test (done)

## Files Modified
- `apps/server/src/approvals/service.ts`
- `apps/server/src/personas/seed.ts`
- `apps/server/src/projects/git.ts`
- `apps/server/src/projects/service.ts`
- `apps/server/test/newproject.test.ts`
- `apps/server/test/projects.test.ts`
- `packages/shared/src/approvals.ts`
- `packages/shared/src/projects.ts`

## Verification Results
2/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test` | 1 | FAIL |
| `pnpm --filter @agenthub/server test -- projects` | 1 | FAIL |
| `pnpm --filter @agenthub/server typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test -- newproject` | 1 | FAIL |

## Key Decisions
- commitSpec in projects/git.ts duplicates merge.ts's hardening constants, because merge.ts is off limits. It assumes the default branch is "main", which initRepo creates (marked as a shortcut).
- write_spec commits go through the existing mergeQueue, since they mutate the main checkout.
- The guide lives in seed.ts and manager.ts imports it, so the seed and the per-turn prompt can't drift.

## Issues Encountered
- test/approvals.test.ts line ~200 calls createProjectRequest for the same name "Fresh" after it already exists. That now correctly throws 409 slug_taken at request time, so the test fails. The file is not in my write list.
- BLOCKER: $ pnpm --filter @agenthub/server test (exit 1)

## Escalations
| # | Severity | Type | Decision | Status | Resolution |
|---|----------|------|----------|--------|------------|
| 1 | warning | out-of-scope file | Update apps/server/test/approvals.test.ts "create_project approval executes and the project exists". Create the second request `b` before approving `a` (so it exercises execution-time name_taken), or assert the request-time 409 slug_taken instead. | pending | INVALID: type "out-of-scope file" is not one of architecture, dependency, scope, schema, api, deletion, infrastructure, quality |
| 2 | info | schema | Add "write_spec" to the approvals.kind enum in apps/server/src/db/schema.ts. | pending |  |
| 3 | blocker | quality | Resolve: $ pnpm --filter @agenthub/server test (exit 1) | pending |  |

- #1 context: The plan requires a duplicate slug to return 409 at request time, which breaks the existing test's sequence. I did not edit the file because it is outside my write list. The full suite stays red until it is updated.
- #2 context: schema.ts is off limits. The Drizzle enum is type-only and no migration has a CHECK, so I used a cast with a comment in approvals/service.ts insert(). No runtime effect, but the types disagree until schema.ts is updated.
- #3 context: Verification failed (pnpm --filter @agenthub/server test; pnpm --filter @agenthub/server test -- projects; pnpm --filter @agenthub/server test -- newproject); a BLOCKER is not auto-fixed.

## Handoff Context
- **Key outputs**: apps/server/src/approvals/service.ts; apps/server/src/personas/seed.ts; apps/server/src/projects/git.ts; apps/server/src/projects/service.ts; apps/server/test/newproject.test.ts; apps/server/test/projects.test.ts; packages/shared/src/approvals.ts; packages/shared/src/projects.ts
- **Decisions made**: commitSpec in projects/git.ts duplicates merge.ts's hardening constants, because merge.ts is off limits. It assumes the default branch is "main", which initRepo creates (marked as a shortcut).; write_spec commits go through the existing mergeQueue, since they mutate the main checkout.; The guide lives in seed.ts and manager.ts imports it, so the seed and the per-turn prompt can't drift.
- **Open questions**: (none)
- **Conventions established**: Result shapes: create_project {projectId, slug, githubUrl, firstTasks}; write_spec {projectId, committed: true, pushError?}; failed write_spec {reason: dirty_tree|base_changed|unsafe_repo_config}.; Approval payloads include slug, visibility, stack, spec and firstTasks (create_project) and projectName and markdown (write_spec) for the 05-03 UI.; Fake claude's auto-continue turns don't write an argv file, so the test checks the echoed assistant text for the approval id and for the absence of spec or github content.

## Requirements Covered
- REQ-13
- REQ-14

### Failed verification output
`pnpm --filter @agenthub/server test`
```
.md on main, dirty tree fails, reject leaves the spec  344ms
 ✓ test/auth.test.ts (11 tests) 555ms
 ✓ test/personas.test.ts (7 tests) 464ms
 ✓ test/mcp.test.ts (5 tests) 1594ms
   ✓ mcp > spawn_agent by persona name sets origin, respects caps; status, output, cancel  524ms
   ✓ mcp > gated tools only create pending approvals; approving needs the cookie; every call is audited  442ms
 ✓ test/codex-adapter.test.ts (4 tests) 6ms
 ✓ test/claude-adapter.test.ts (8 tests) 5ms
 ✓ test/settings.test.ts (3 tests) 223ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  test/approvals.test.ts > approvals > create_project approval executes and the project exists
Error: slug_taken
 ❯ ApprovalService.createProjectRequest src/approvals/service.ts:122:22
    120|     const slug = slugify(name);
    121|     const taken = this.d.db.select({ id: projects.id }).from(projects)…
    122|     if (taken) throw new ApprovalError(409, "slug_taken");
       |                      ^
    123|     const payload: CreateProjectPayload = {
    124|       name, description: description ?? "", slug, visibility: "private…
 ❯ test/approvals.test.ts:200:29

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 11 passed (12)
      Tests  1 failed | 106 passed (107)
   Start at  03:11:28
   Duration  11.52s (transform 504ms, setup 0ms, collect 6.39s, tests 24.86s, environment 2ms, prepare 656ms)

/home/user/triad-app/apps/server:
 ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL  @agenthub/server@0.0.0 test: `vitest run`
Exit status 1

```
`pnpm --filter @agenthub/server test -- projects`
```
1 tests) 585ms
 ✓ test/personas.test.ts (7 tests) 526ms
 ✓ test/mcp.test.ts (5 tests) 1843ms
   ✓ mcp > rejects missing, unknown, revoked and expired tokens  329ms
   ✓ mcp > spawn_agent by persona name sets origin, respects caps; status, output, cancel  535ms
   ✓ mcp > gated tools only create pending approvals; approving needs the cookie; every call is audited  510ms
 ✓ test/claude-adapter.test.ts (8 tests) 10ms
 ✓ test/codex-adapter.test.ts (4 tests) 6ms
 ✓ test/settings.test.ts (3 tests) 292ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  test/approvals.test.ts > approvals > create_project approval executes and the project exists
Error: slug_taken
 ❯ ApprovalService.createProjectRequest src/approvals/service.ts:122:22
    120|     const slug = slugify(name);
    121|     const taken = this.d.db.select({ id: projects.id }).from(projects)…
    122|     if (taken) throw new ApprovalError(409, "slug_taken");
       |                      ^
    123|     const payload: CreateProjectPayload = {
    124|       name, description: description ?? "", slug, visibility: "private…
 ❯ test/approvals.test.ts:200:29

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 11 passed (12)
      Tests  1 failed | 106 passed (107)
   Start at  03:11:40
   Duration  11.36s (transform 394ms, setup 0ms, collect 5.98s, tests 24.56s, environment 2ms, prepare 696ms)

/home/user/triad-app/apps/server:
 ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL  @agenthub/server@0.0.0 test: `vitest run -- projects`
Exit status 1

```
`pnpm --filter @agenthub/server test -- newproject`
```
rty tree fails, reject leaves the spec  377ms
 ✓ test/mcp.test.ts (5 tests) 1652ms
   ✓ mcp > spawn_agent by persona name sets origin, respects caps; status, output, cancel  554ms
   ✓ mcp > gated tools only create pending approvals; approving needs the cookie; every call is audited  450ms
 ✓ test/auth.test.ts (11 tests) 628ms
 ✓ test/claude-adapter.test.ts (8 tests) 7ms
 ✓ test/personas.test.ts (7 tests) 522ms
 ✓ test/codex-adapter.test.ts (4 tests) 11ms
 ✓ test/settings.test.ts (3 tests) 253ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  test/approvals.test.ts > approvals > create_project approval executes and the project exists
Error: slug_taken
 ❯ ApprovalService.createProjectRequest src/approvals/service.ts:122:22
    120|     const slug = slugify(name);
    121|     const taken = this.d.db.select({ id: projects.id }).from(projects)…
    122|     if (taken) throw new ApprovalError(409, "slug_taken");
       |                      ^
    123|     const payload: CreateProjectPayload = {
    124|       name, description: description ?? "", slug, visibility: "private…
 ❯ test/approvals.test.ts:200:29

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 11 passed (12)
      Tests  1 failed | 106 passed (107)
   Start at  03:11:56
   Duration  11.22s (transform 427ms, setup 0ms, collect 6.14s, tests 24.66s, environment 1ms, prepare 598ms)

/home/user/triad-app/apps/server:
 ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL  @agenthub/server@0.0.0 test: `vitest run -- newproject`
Exit status 1

```

## Token Usage
20 requests, 1356684 input tokens (1275635 cached), 21496 output tokens, $0.6727
