# Plan 01-01 Summary: Workspace, server core and auth

## Result
**Status**: Complete
**Wave**: 1
**Agent**: engineering-backend-architect
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 17 | 0 | 17 | mandatory |
| engineering-senior-developer | — | 23 | 0 | 23 | heuristic |
| engineering-infrastructure-devops | — | 18 | 0 | 18 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Workspace scaffold and shared schemas (done)
- [x] Task 2: Server core: config, DB, migrations (done)
- [x] Task 3: Auth: password, session, guard, tests (done)

## Files Modified
- `.gitignore`
- `.npmrc`
- `apps/server/drizzle.config.ts`
- `apps/server/drizzle/0000_giant_forgotten_one.sql`
- `apps/server/drizzle/meta/0000_snapshot.json`
- `apps/server/drizzle/meta/_journal.json`
- `apps/server/package.json`
- `apps/server/scripts/hash-password.ts`
- `apps/server/src/app.ts`
- `apps/server/src/auth.ts`
- `apps/server/src/config.ts`
- `apps/server/src/db/client.ts`
- `apps/server/src/db/schema.ts`
- `apps/server/src/index.ts`
- `apps/server/src/password.ts`
- `apps/server/test/auth.test.ts`
- `apps/server/test/helpers.ts`
- `apps/server/tsconfig.json`
- `apps/server/vitest.config.ts`
- `package.json`
- `packages/shared/package.json`
- `packages/shared/src/index.ts`
- `packages/shared/src/projects.ts`
- `packages/shared/tsconfig.json`
- `pnpm-lock.yaml`
- `pnpm-workspace.yaml`
- `tsconfig.base.json`

## Verification Results
8/8 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm install --frozen-lockfile` | 0 | PASS |
| `pnpm typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test` | 0 | PASS |
| `pnpm install` | 0 | PASS |
| `pnpm --filter @agenthub/shared typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server typecheck` | 0 | PASS |
| `test -n "$(ls apps/server/drizzle/*.sql)"` | 0 | PASS |
| `pnpm --filter @agenthub/server hash-password secret \| grep -q '^scrypt\$'` | 0 | PASS |

## Key Decisions
- zod 3.25 is used, not 4. The tsconfig uses allowImportingTsExtensions with .ts import specifiers, so tsx and vitest both run the source.
- app.db and app.config are decorated onto the Fastify instance, for plan 01-02 to use. buildApp opens and migrates the DB, and closes it on app.close.
- A bad login body returns 400 {error:'bad_request'}. Logout needs a valid session, because only /api/health and /api/auth/login are exempt.
- The default WEB_DIST is resolved from the module URL to apps/web/dist.
- Fastify logging is off when NODE_ENV=test.

## Issues Encountered
(none)

## Escalations
(none)

## Handoff Context
- **Key outputs**: .gitignore; .npmrc; apps/server/drizzle.config.ts; apps/server/drizzle/0000_giant_forgotten_one.sql; apps/server/drizzle/meta/0000_snapshot.json; apps/server/drizzle/meta/_journal.json; apps/server/package.json; apps/server/scripts/hash-password.ts; apps/server/src/app.ts; apps/server/src/auth.ts; apps/server/src/config.ts; apps/server/src/db/client.ts; apps/server/src/db/schema.ts; apps/server/src/index.ts; apps/server/src/password.ts; apps/server/test/auth.test.ts; apps/server/test/helpers.ts; apps/server/tsconfig.json; apps/server/vitest.config.ts; package.json; packages/shared/package.json; packages/shared/src/index.ts; packages/shared/src/projects.ts; packages/shared/tsconfig.json; pnpm-lock.yaml; pnpm-workspace.yaml; tsconfig.base.json
- **Decisions made**: zod 3.25 is used, not 4. The tsconfig uses allowImportingTsExtensions with .ts import specifiers, so tsx and vitest both run the source.; app.db and app.config are decorated onto the Fastify instance, for plan 01-02 to use. buildApp opens and migrates the DB, and closes it on app.close.; A bad login body returns 400 {error:'bad_request'}. Logout needs a valid session, because only /api/health and /api/auth/login are exempt.; The default WEB_DIST is resolved from the module URL to apps/web/dist.; Fastify logging is off when NODE_ENV=test.
- **Open questions**: (none)
- **Conventions established**: Import shared types with `@agenthub/shared`. Add new tables to apps/server/src/db/schema.ts, then run `pnpm --filter @agenthub/server db:generate`. Migrations are applied at boot.; Tests use makeApp() from apps/server/test/helpers.ts, which returns {app, login()}. login() returns a cookie header string, and a fresh app is created per test.; New /api routes are guarded automatically by the onRequest hook in apps/server/src/auth.ts. The only exemptions are in `requireAuthExempt`.; Config has GITHUB_ENABLED, GITHUB_OWNER, GH_BIN, GIT_BIN, but nothing uses them yet.

## Requirements Covered
- REQ-02

## Token Usage
6 requests, 238476 input tokens (191345 cached), 10463 output tokens, $0.2607
