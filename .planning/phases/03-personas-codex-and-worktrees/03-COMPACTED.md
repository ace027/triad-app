---
phase: 03-personas-codex-and-worktrees
compacted: 2026-12-16
original_summaries: [03-01-SUMMARY.md, 03-02-SUMMARY.md, 03-03-SUMMARY.md, 03-04-SUMMARY.md]
requirements_satisfied: [REQ-08, REQ-10, REQ-07, REQ-09, REQ-16]
---

# Phase 3: Personas, Codex and Worktrees — Compacted Summary

## Deliverables
- 03-01 Personas and settings: data, seeds and API (Complete): apps/server/drizzle/0003_brown_hobgoblin.sql, apps/server/drizzle/meta/0003_snapshot.json, apps/server/drizzle/meta/_journal.json, apps/server/src/app.ts, apps/server/src/db/schema.ts, apps/server/src/personas/routes.ts, apps/server/src/personas/seed.ts, apps/server/src/personas/service.ts, apps/server/src/settings/routes.ts, apps/server/src/settings/service.ts, apps/server/test/personas.test.ts, apps/server/test/settings.test.ts, packages/shared/src/index.ts, packages/shared/src/personas.ts, packages/shared/src/settings.ts
- 03-02 Codex adapter and persona-aware adapters (Complete): .env.example, apps/server/src/adapters/claude.ts, apps/server/src/adapters/codex.ts, apps/server/src/adapters/index.ts, apps/server/src/config.ts, apps/server/test/claude-adapter.test.ts, apps/server/test/codex-adapter.test.ts, apps/server/test/fixtures/codex-stream.jsonl, docker-compose.yml, packages/shared/src/adapter.ts
- 03-03 Worktrees, scheduler and diff API (Complete): apps/server/src/app.ts, apps/server/src/runs/manager.ts, apps/server/src/runs/routes.ts, apps/server/src/runs/worktree.ts, apps/server/test/fixtures/fake-claude.sh, apps/server/test/runs.test.ts, apps/server/test/scheduler.test.ts, packages/shared/src/runs.ts
- 03-04 Personas, Settings and project run UI (Complete)

## Decisions
- 03-01: config.ts has no CODEX_SANDBOX and is outside my file list, so settings/routes.ts reads `process.env.CODEX_SANDBOX ?? "workspace-write"`. I left a shortcut comm
- 03-01: An isOrchestrator update clears the flag on the other personas inside the same transaction. The persona_in_use check also runs inside the delete transaction.
- 03-01: Each persona and settings plugin has its own error handler, like projects/routes.ts.
- 03-02: mcp_tool_call result isError is true when status is "failed" or an error field is set
- 03-02: turn.failed with no error message falls back to "turn failed"
- 03-02: options.sandbox overrides the CODEX_SANDBOX config value when set
- 03-03: The run env is allowlisted, so the fake-claude modes travel in the task string (write:<file>, sleep:<secs>, pwd:<outfile>). The FAKE_CLAUDE_* env vars from the 
- 03-03: queuePosition is 1-based FIFO among queued runs, and null when the run is not queued.
- 03-03: The diff base is the repo's current branch at request time, because it is not stored per run. The code has a shortcut comment.
- 03-04: RunView polls GET /api/runs/:id for `queuePosition`, because the status stream does not carry it.
- 03-04: A persona delete 409 whose body error is `persona_in_use` shows "Persona has active runs". Any other 409 shows "Name already used".

## Conventions and Open Questions
- 03-01 convention: `getPersona(db, id)` and `listPersonas(db)` are in apps/server/src/personas/service.ts. `getSettings(db)` is in apps/server/src/settings/service.ts.
- 03-01 convention: `app.onCapsChanged` is a no-op placeholder. Plan 03 should overwrite it with `app.onCapsChanged = () => runs.pump()`. It is a plain property, so assignment work
- 03-01 convention: Persona.allowedTools comes back as a parsed string[]. An empty array means the CLI default.
- 03-02 convention: Wave 2 (03-03) passes rolePrompt and allowedTools from the persona to buildCommand and uses getAdapter(persona.backend, config) instead of the hardcoded 'claude
- 03-02 convention: Codex results have final.summary null, so RunManager must fall back to the last assistant_text (truncated to 2000 chars).
- 03-02 convention: A failed codex turn also reaches the UI through a result event with isError. A top-level error comes through as a stderr event.
- 03-03 convention: RunManager.pump() and queuePosition(id) are public. GET /api/runs/:id returns {...run, queuePosition}. GET /api/runs/:id/diff returns {branch, base, worktreePat
- 03-03 convention: Worktrees and branches are kept after a run ends. Phase 4 must merge them and clean them up.
- 03-03 convention: Starting a run needs a personaId. An unknown persona gives 404 persona_not_found. The orchestrator persona gives 400 orchestrator_persona.

## Files Modified
| File | Change |
|------|--------|
| `apps/server/drizzle/0003_brown_hobgoblin.sql` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/drizzle/meta/0003_snapshot.json` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/drizzle/meta/_journal.json` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/src/app.ts` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/src/db/schema.ts` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/src/personas/routes.ts` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/src/personas/seed.ts` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/src/personas/service.ts` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/src/settings/routes.ts` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/src/settings/service.ts` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/test/personas.test.ts` | 03-01: Personas and settings: data, seeds and API |
| `apps/server/test/settings.test.ts` | 03-01: Personas and settings: data, seeds and API |
| `packages/shared/src/index.ts` | 03-01: Personas and settings: data, seeds and API |
| `packages/shared/src/personas.ts` | 03-01: Personas and settings: data, seeds and API |
| `packages/shared/src/settings.ts` | 03-01: Personas and settings: data, seeds and API |
| `.env.example` | 03-02: Codex adapter and persona-aware adapters |
| `apps/server/src/adapters/claude.ts` | 03-02: Codex adapter and persona-aware adapters |
| `apps/server/src/adapters/codex.ts` | 03-02: Codex adapter and persona-aware adapters |
| `apps/server/src/adapters/index.ts` | 03-02: Codex adapter and persona-aware adapters |
| `apps/server/src/config.ts` | 03-02: Codex adapter and persona-aware adapters |
| `apps/server/test/claude-adapter.test.ts` | 03-02: Codex adapter and persona-aware adapters |
| `apps/server/test/codex-adapter.test.ts` | 03-02: Codex adapter and persona-aware adapters |
| `apps/server/test/fixtures/codex-stream.jsonl` | 03-02: Codex adapter and persona-aware adapters |
| `docker-compose.yml` | 03-02: Codex adapter and persona-aware adapters |
| `packages/shared/src/adapter.ts` | 03-02: Codex adapter and persona-aware adapters |
| `apps/server/src/app.ts` | 03-03: Worktrees, scheduler and diff API |
| `apps/server/src/runs/manager.ts` | 03-03: Worktrees, scheduler and diff API |
| `apps/server/src/runs/routes.ts` | 03-03: Worktrees, scheduler and diff API |
| `apps/server/src/runs/worktree.ts` | 03-03: Worktrees, scheduler and diff API |
| `apps/server/test/fixtures/fake-claude.sh` | 03-03: Worktrees, scheduler and diff API |
| `apps/server/test/runs.test.ts` | 03-03: Worktrees, scheduler and diff API |
| `apps/server/test/scheduler.test.ts` | 03-03: Worktrees, scheduler and diff API |
| `packages/shared/src/runs.ts` | 03-03: Worktrees, scheduler and diff API |

## Verification
- 03-01 (REQ-08, REQ-10): 5/5 verification commands passed
- 03-02 (REQ-07): 6/6 verification commands passed
- 03-03 (REQ-09, REQ-10, REQ-16): 3/3 verification commands passed
- 03-04 (REQ-08, REQ-10, REQ-16): 2/2 verification commands passed

## Agents
- 03-01: engineering-backend-architect
- 03-02: engineering-ai-engineer
- 03-03: engineering-backend-architect
- 03-04: engineering-frontend-developer

## Also Covered
- apps/server/test/helpers.ts
- apps/web/src/App.tsx
- apps/web/src/components/Layout.tsx
- apps/web/src/pages/Personas.tsx
- apps/web/src/pages/Settings.tsx
- apps/web/src/components/PersonaForm.tsx
- apps/web/src/components/StartRunForm.tsx
- apps/web/src/components/RunList.tsx
- apps/web/src/pages/RunView.tsx
- apps/web/src/components/RunDiff.tsx
