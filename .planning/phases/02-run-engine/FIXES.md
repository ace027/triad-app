# Phase 2: Run Engine — Review Fixes

Fixes applied by the review loop, one section per cycle. Re-review decides whether each one holds.

## Cycle 1

**Date**: 2026-12-16
**Checks**: 15/15 passed
**Files changed**: `apps/server/src/runs/manager.ts`, `apps/server/test/runs.test.ts`, `apps/web/src/components/LogStream.tsx`, `apps/web/src/pages/RunView.tsx`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-001 | critical | `apps/server/src/runs/manager.ts` | engineering-backend-architect | fix applied | F-001 fixed in manager.ts. execute() is now a wrapper that never rejects. On any error it logs, SIGKILLs the child's process group if one exists, and marks the run failed with an "internal error" summary. The inner body, including mkdir and createWriteStream, is inside that try. The jsonl stream has an early 'error' listener, and the stdout, stderr and spawn-error handlers catch and log their own errors. start() also has a `.catch` before `.finally`. |
| F-002 | major | `apps/web/src/components/LogStream.tsx` | engineering-frontend-developer | not fixed | partial |
| F-003 | major | `apps/web/src/components/LogStream.tsx` | engineering-frontend-developer | not fixed | partial |
| F-004 | major | `apps/web/src/pages/RunView.tsx` | engineering-frontend-developer | not fixed | partial |

## Cycle 2

**Date**: 2026-12-16
**Checks**: 15/15 passed
**Files changed**: `apps/web/.triad/ui/check/report.json`, `apps/web/.triad/ui/check/server.log`, `apps/web/.triad/ui/runs.jsonl`, `apps/web/src/pages/RunView.tsx`, `apps/web/src/ws.ts`, `apps/web/.triad/ui/check/runs-x-1280.png`, `apps/web/.triad/ui/check/runs-x-390.png`

| Finding | Severity | File | Agent | Status | Notes |
|---------|----------|------|-------|--------|-------|
| F-005 | major | `apps/web/src/ws.ts (used by apps/web/src/pages/RunView.tsx)` | engineering-frontend-developer | fix applied | F-004 and F-005 are fixed together. openRunStream now takes onState(connected) in place of onClose. It calls onState(false) in ws.onclose before it schedules the retry, and onState(true) in ws.onopen. A terminal run or a 4404 close ends without a retry and without onState(false). RunView tracks `reconnecting`. While the run is active it shows "Connection lost, retrying…" in the aria-live region. The dead streamEnded path and the "Reload the page" text are deleted. |
| F-004 | major | `apps/web/src/pages/RunView.tsx` | engineering-frontend-developer | fix applied | F-004 and F-005 are fixed together. openRunStream now takes onState(connected) in place of onClose. It calls onState(false) in ws.onclose before it schedules the retry, and onState(true) in ws.onopen. A terminal run or a 4404 close ends without a retry and without onState(false). RunView tracks `reconnecting`. While the run is active it shows "Connection lost, retrying…" in the aria-live region. The dead streamEnded path and the "Reload the page" text are deleted. |
