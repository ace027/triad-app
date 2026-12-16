---
phase: 01-foundation
compacted: 2026-12-16
original_summaries: [01-01-SUMMARY.md, 01-02-SUMMARY.md, 01-03-SUMMARY.md, 01-04-SUMMARY.md]
requirements_satisfied: [REQ-02, REQ-03, REQ-04, REQ-15, REQ-01]
---

# Phase 1: Foundation — Compacted Summary

## Deliverables
- 01-01 Workspace, server core and auth (Complete): .gitignore, .npmrc, apps/server/drizzle.config.ts, apps/server/drizzle/0000_giant_forgotten_one.sql, apps/server/drizzle/meta/0000_snapshot.json, apps/server/drizzle/meta/_journal.json, apps/server/package.json, apps/server/scripts/hash-password.ts, apps/server/src/app.ts, apps/server/src/auth.ts, apps/server/src/config.ts, apps/server/src/db/client.ts, apps/server/src/db/schema.ts, apps/server/src/index.ts, apps/server/src/password.ts, apps/server/test/auth.test.ts, apps/server/test/helpers.ts, apps/server/tsconfig.json, apps/server/vitest.config.ts, package.json, packages/shared/package.json, packages/shared/src/index.ts, packages/shared/src/projects.ts, packages/shared/tsconfig.json, pnpm-lock.yaml, pnpm-workspace.yaml, tsconfig.base.json
- 01-02 Projects API with git and GitHub remote (Complete)
- 01-03 Web app: login, dashboard, PWA (Complete): apps/web/index.html, apps/web/package.json, apps/web/public/apple-touch-icon.png, apps/web/public/icon-192.png, apps/web/public/icon-512.png, apps/web/public/icon.svg, apps/web/src/App.tsx, apps/web/src/api.ts, apps/web/src/components/CreateProjectForm.tsx, apps/web/src/components/Layout.tsx, apps/web/src/components/ProjectCard.tsx, apps/web/src/index.css, apps/web/src/main.tsx, apps/web/src/pages/Dashboard.tsx, apps/web/src/pages/Login.tsx, apps/web/src/pages/ProjectDetail.tsx, apps/web/tsconfig.json, apps/web/vite.config.ts, pnpm-lock.yaml
- 01-04 Docker image, compose and Twingate (Complete): .dockerignore, .env.example, Dockerfile, README.md, docker-compose.yml, scripts/check-compose.sh

## Decisions
- 01-01: zod 3.25 is used, not 4. The tsconfig uses allowImportingTsExtensions with .ts import specifiers, so tsx and vitest both run the source.
- 01-01: app.db and app.config are decorated onto the Fastify instance, for plan 01-02 to use. buildApp opens and migrates the DB, and closes it on app.close.
- 01-01: A bad login body returns 400 {error:'bad_request'}. Logout needs a valid session, because only /api/health and /api/auth/login are exempt.
- 01-02: GIT_BIN and GH_BIN are passed to the git.ts functions as parameters, not read inside them.
- 01-03: Update uses PATCH `/api/projects/:id`. Delete reads `note` or `message` from the response body and shows it in an alert, since 01-02's exact shape wasn't visibl
- 01-03: 502 detail is read from the response body's `message`, `detail` or `error`.
- 01-03: No test files for the web package, because the plan did not ask for them.
- 01-04: check-compose.sh appends placeholder TWINGATE_* values to its temp env file, because compose requires them and .env.example leaves them blank.
- 01-04: check-compose.sh copies .env.example to .env if .env is missing, because env_file needs it to exist, and removes it afterwards.
- 01-04: HOST_UID, HOST_GID, HOST_HOME and the TWINGATE_* vars use `${VAR:?msg}` so compose fails with a clear message when they are unset.

## Conventions and Open Questions
- 01-01 convention: Import shared types with `@agenthub/shared`. Add new tables to apps/server/src/db/schema.ts, then run `pnpm --filter @agenthub/server db:generate`. Migrations a
- 01-01 convention: Tests use makeApp() from apps/server/test/helpers.ts, which returns {app, login()}. login() returns a cookie header string, and a fresh app is created per test.
- 01-01 convention: New /api routes are guarded automatically by the onRequest hook in apps/server/src/auth.ts. The only exemptions are in `requireAuthExempt`.
- 01-02 convention: The service is `createService(db, config)`. The error classes are SlugTakenError, GithubError and InvalidError, all exported from apps/server/src/projects/servi
- 01-03 convention: Server serves `apps/web/dist` (SPA fallback) as it did before
- 01-03 convention: the `/api` navigation denylist keeps the service worker off API calls.
- 01-03 convention: Confirm that 01-02 uses PATCH for update, returns a JSON array from `GET /api/projects`, and returns a `{note}` or `{message}` body from DELETE. If not, adjust 
- 01-04 convention: The app is reached at http://agenthub:3000 through Twingate, using the compose network alias `agenthub`.
- 01-04 convention: COOKIE_SECURE stays false in the example because Twingate serves plain http
- 01-04 convention: set it true only if HTTPS is added.

## Files Modified
| File | Change |
|------|--------|
| `.gitignore` | 01-01: Workspace, server core and auth |
| `.npmrc` | 01-01: Workspace, server core and auth |
| `apps/server/drizzle.config.ts` | 01-01: Workspace, server core and auth |
| `apps/server/drizzle/0000_giant_forgotten_one.sql` | 01-01: Workspace, server core and auth |
| `apps/server/drizzle/meta/0000_snapshot.json` | 01-01: Workspace, server core and auth |
| `apps/server/drizzle/meta/_journal.json` | 01-01: Workspace, server core and auth |
| `apps/server/package.json` | 01-01: Workspace, server core and auth |
| `apps/server/scripts/hash-password.ts` | 01-01: Workspace, server core and auth |
| `apps/server/src/app.ts` | 01-01: Workspace, server core and auth |
| `apps/server/src/auth.ts` | 01-01: Workspace, server core and auth |
| `apps/server/src/config.ts` | 01-01: Workspace, server core and auth |
| `apps/server/src/db/client.ts` | 01-01: Workspace, server core and auth |
| `apps/server/src/db/schema.ts` | 01-01: Workspace, server core and auth |
| `apps/server/src/index.ts` | 01-01: Workspace, server core and auth |
| `apps/server/src/password.ts` | 01-01: Workspace, server core and auth |
| `apps/server/test/auth.test.ts` | 01-01: Workspace, server core and auth |
| `apps/server/test/helpers.ts` | 01-01: Workspace, server core and auth |
| `apps/server/tsconfig.json` | 01-01: Workspace, server core and auth |
| `apps/server/vitest.config.ts` | 01-01: Workspace, server core and auth |
| `package.json` | 01-01: Workspace, server core and auth |
| `packages/shared/package.json` | 01-01: Workspace, server core and auth |
| `packages/shared/src/index.ts` | 01-01: Workspace, server core and auth |
| `packages/shared/src/projects.ts` | 01-01: Workspace, server core and auth |
| `packages/shared/tsconfig.json` | 01-01: Workspace, server core and auth |
| `pnpm-lock.yaml` | 01-01: Workspace, server core and auth |
| `pnpm-workspace.yaml` | 01-01: Workspace, server core and auth |
| `tsconfig.base.json` | 01-01: Workspace, server core and auth |
| `apps/web/index.html` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/package.json` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/public/apple-touch-icon.png` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/public/icon-192.png` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/public/icon-512.png` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/public/icon.svg` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/App.tsx` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/api.ts` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/components/CreateProjectForm.tsx` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/components/Layout.tsx` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/components/ProjectCard.tsx` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/index.css` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/main.tsx` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/pages/Dashboard.tsx` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/pages/Login.tsx` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/src/pages/ProjectDetail.tsx` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/tsconfig.json` | 01-03: Web app: login, dashboard, PWA |
| `apps/web/vite.config.ts` | 01-03: Web app: login, dashboard, PWA |
| `pnpm-lock.yaml` | 01-03: Web app: login, dashboard, PWA |
| `.dockerignore` | 01-04: Docker image, compose and Twingate |
| `.env.example` | 01-04: Docker image, compose and Twingate |
| `Dockerfile` | 01-04: Docker image, compose and Twingate |
| `README.md` | 01-04: Docker image, compose and Twingate |
| `docker-compose.yml` | 01-04: Docker image, compose and Twingate |
| `scripts/check-compose.sh` | 01-04: Docker image, compose and Twingate |

## Verification
- 01-01 (REQ-02): 8/8 verification commands passed
- 01-02 (REQ-03, REQ-04): 4/4 verification commands passed
- 01-03 (REQ-04, REQ-15): 6/6 verification commands passed
- 01-04 (REQ-01): 9/9 verification commands passed

## Agents
- 01-01: engineering-backend-architect
- 01-02: engineering-backend-architect
- 01-03: engineering-frontend-developer
- 01-04: engineering-infrastructure-devops

## Also Covered
- apps/server/src/projects/routes.ts
- apps/server/src/projects/service.ts
- apps/server/src/projects/git.ts
- apps/server/src/projects/slug.ts
- apps/server/test/projects.test.ts
- apps/server/test/fixtures/fake-gh.sh
