# Phase 1: Foundation — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-16
**Checks**: 27/27 passed
**Files changed**: `apps/server/src/auth.ts`, `apps/server/src/projects/service.ts`, `apps/server/test/projects.test.ts`, `apps/web/src/api.ts`, `apps/web/src/components/ProjectCard.tsx`, `apps/web/src/pages/Dashboard.tsx`, `apps/web/.triad/ui/check/home-1280.png`, `apps/web/.triad/ui/check/home-390.png`, `apps/web/.triad/ui/check/report.json`, `apps/web/.triad/ui/check/server.log`, `apps/web/.triad/ui/runs.jsonl`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | major | `apps/server/src/projects/service.ts` | engineering-backend-architect | fix applied | F-001, F-004 and F-009 are fixed. Two new tests cover the unauthenticated bypass paths and a concurrent create. |
| F-004 | critical | `apps/web/src/api.ts` | engineering-backend-architect | fix applied | F-001, F-004 and F-009 are fixed. Two new tests cover the unauthenticated bypass paths and a concurrent create. |
| F-009 | blocker | `apps/server/src/auth.ts` | engineering-backend-architect | fix applied | F-001, F-004 and F-009 are fixed. Two new tests cover the unauthenticated bypass paths and a concurrent create. |
| F-003 | critical | `apps/web/src/api.ts (with apps/web/src/App.tsx)` | engineering-senior-developer | fix applied | F-010 fixed. Slug collisions now get -2, -3 and so on, and 409 is kept only for an exact repeat of a name. F-003 was already fixed on disk: api.ts exempts /api/auth/me from the hard redirect, so the reload loop is gone. I made no change there. |
| F-010 | major | `apps/server/src/projects/slug.ts (used by apps/server/src/projects/service.ts)` | engineering-senior-developer | fix applied | F-010 fixed. Slug collisions now get -2, -3 and so on, and 409 is kept only for an exact repeat of a name. F-003 was already fixed on disk: api.ts exempts /api/auth/me from the hard redirect, so the reload loop is gone. I made no change there. |
| F-006 | major | `apps/web/src/components/ProjectCard.tsx` | engineering-frontend-developer | fix applied | Fixed F-006 and F-007 in the two web files. `tsc --noEmit` passes. I did not run the server tests or the backend. The Dashboard was not seen in a browser, because the API returned 500 and the checker only reached the login page. |
| F-007 | major | `apps/web/src/pages/Dashboard.tsx` | engineering-frontend-developer | fix applied | Fixed F-006 and F-007 in the two web files. `tsc --noEmit` passes. I did not run the server tests or the backend. The Dashboard was not seen in a browser, because the API returned 500 and the checker only reached the login page. |

## Cycle 2

**Date**: 2026-12-16
**Checks**: 27/27 passed
**Files changed**: `apps/web/.triad/ui/check/report.json`, `apps/web/.triad/ui/check/server.log`, `apps/web/.triad/ui/runs.jsonl`, `apps/web/.triad/ui/check/home-1280-step1.png`, `apps/web/.triad/ui/check/home-1280-step2.png`, `apps/web/.triad/ui/check/home-1280-step3.png`, `apps/web/.triad/ui/check/home-390-step1.png`, `apps/web/.triad/ui/check/home-390-step2.png`, `apps/web/.triad/ui/check/home-390-step3.png`, `apps/web/.triad/ui/steps.json`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-012 | major | `apps/web/.triad/ui/check/report.json (with home-1280.png, home-390.png, server.log, runs.jsonl)` | engineering-senior-developer | fix applied | I reran the UI check with the API up (127.0.0.1:3000) and 3 seeded projects. A scripted login ran first, and I checked / at 1280 and 390. The Dashboard rendered 3 ProjectCards at both widths. I viewed home-1280-step3.png and home-390-step3.png. The cards are 3 across at 1280 and stacked at 390, with no overflow, overlap or clipping. The report lists 23 issues, all in the three categories below. I did not change Login.tsx. |
