---
phase: 02-run-engine
compacted: 2026-12-16
original_summaries: [02-01-SUMMARY.md, 02-02-SUMMARY.md, 02-03-SUMMARY.md, 02-04-SUMMARY.md]
requirements_satisfied: [REQ-05, REQ-07, REQ-06, REQ-04]
---

# Phase 2: Run Engine — Compacted Summary

## Deliverables
- 02-01 Run model, adapter interface and claude adapter (Complete): apps/server/drizzle/0001_fine_lenny_balinger.sql, apps/server/drizzle/meta/0001_snapshot.json, apps/server/drizzle/meta/_journal.json, apps/server/src/adapters/claude.ts, apps/server/src/adapters/index.ts, apps/server/src/config.ts, apps/server/src/db/schema.ts, apps/server/test/claude-adapter.test.ts, apps/server/test/fixtures/claude-stream.jsonl, packages/shared/src/adapter.ts, packages/shared/src/index.ts, packages/shared/src/runs.ts
- 02-02 RunManager, run API and WebSocket stream (Complete): apps/server/package.json, apps/server/src/app.ts, apps/server/src/runs/manager.ts, apps/server/src/runs/routes.ts, apps/server/src/runs/stream.ts, apps/server/test/fixtures/fake-claude.sh, apps/server/test/helpers.ts, apps/server/test/runs.test.ts, pnpm-lock.yaml
- 02-03 Run UI: start, live log, cancel (Complete)
- 02-04 Restore CLI login mounts in Docker (Complete): .env.example, README.md

## Decisions
- 02-01: createClaudeAdapter takes the config object, and getAdapter delegates to it
- 02-01: A non-JSON line becomes a raw event with payload {text: line}. A JSON value that is not an object becomes a raw event with the parsed value as its payload.
- 02-01: final.summary is null when the result has no string `result` field
- 02-02: The fake CLI takes its mode from the task text (`<mode>` or `<mode>:<arg>`), because the env allowlist blocks `FAKE_CLAUDE_MODE` and `FAKE_CLAUDE_ENV_OUT`. The 
- 02-02: `shutdown()` stops live runs with SIGTERM and then SIGKILL after the grace period, and marks them `interrupted` (not cancelled or failed).
- 02-02: A spawn failure such as ENOENT goes through the normal close path: a stderr event, then `failed` with `exitCode` null.
- 02-03: openRunStream stops reconnecting when it sees a terminal status message or a 4404 close, so a finished run does one replay and no reconnect loop.
- 02-03: RunList only polls while a run is queued or running.

## Conventions and Open Questions
- 02-01 convention: Import the types and BackendAdapter from "@agenthub/shared", and getAdapter from apps/server/src/adapters/index.ts.
- 02-01 convention: parseLine returns sessionId on the system and result events, and final only on the result event. The runner should use final to set status and summary.
- 02-01 convention: run_events.payload is a JSON string, so the runner must JSON.stringify on write. The payload for a status event is not defined yet.
- 02-02 convention: `app.runs` exposes `start`, `cancel`, `get`, `list`, `events` and `subscribe`. `RunError(statusCode, code)` is the error type.
- 02-02 convention: WS messages are `StreamMessage` JSON. The first message is always `{kind:'status'}`. The socket closes with 1000 after the terminal status and with 4404 for an 
- 02-02 convention: Tests can attach a message listener early with `app.injectWS(path, {headers}, {onInit})`, since the replay is sent immediately on connect.
- 02-03 convention: relativeTime is exported from ProjectCard.tsx, and RunList imports it from there.
- 02-03 convention: The UI relies on the 02-02 contract: StreamMessage JSON, close code 4404 for an unknown run, and event payload field names (text, name, input, content, isError,
- 02-04 convention: Compose now passes CLAUDE_BIN, CLAUDE_PERMISSION_MODE, RUN_KILL_GRACE_MS and CODEX_BIN to the app. The server config must read these names. The container needs 

## Files Modified
| File | Change |
|------|--------|
| `apps/server/drizzle/0001_fine_lenny_balinger.sql` | 02-01: Run model, adapter interface and claude adapter |
| `apps/server/drizzle/meta/0001_snapshot.json` | 02-01: Run model, adapter interface and claude adapter |
| `apps/server/drizzle/meta/_journal.json` | 02-01: Run model, adapter interface and claude adapter |
| `apps/server/src/adapters/claude.ts` | 02-01: Run model, adapter interface and claude adapter |
| `apps/server/src/adapters/index.ts` | 02-01: Run model, adapter interface and claude adapter |
| `apps/server/src/config.ts` | 02-01: Run model, adapter interface and claude adapter |
| `apps/server/src/db/schema.ts` | 02-01: Run model, adapter interface and claude adapter |
| `apps/server/test/claude-adapter.test.ts` | 02-01: Run model, adapter interface and claude adapter |
| `apps/server/test/fixtures/claude-stream.jsonl` | 02-01: Run model, adapter interface and claude adapter |
| `packages/shared/src/adapter.ts` | 02-01: Run model, adapter interface and claude adapter |
| `packages/shared/src/index.ts` | 02-01: Run model, adapter interface and claude adapter |
| `packages/shared/src/runs.ts` | 02-01: Run model, adapter interface and claude adapter |
| `apps/server/package.json` | 02-02: RunManager, run API and WebSocket stream |
| `apps/server/src/app.ts` | 02-02: RunManager, run API and WebSocket stream |
| `apps/server/src/runs/manager.ts` | 02-02: RunManager, run API and WebSocket stream |
| `apps/server/src/runs/routes.ts` | 02-02: RunManager, run API and WebSocket stream |
| `apps/server/src/runs/stream.ts` | 02-02: RunManager, run API and WebSocket stream |
| `apps/server/test/fixtures/fake-claude.sh` | 02-02: RunManager, run API and WebSocket stream |
| `apps/server/test/helpers.ts` | 02-02: RunManager, run API and WebSocket stream |
| `apps/server/test/runs.test.ts` | 02-02: RunManager, run API and WebSocket stream |
| `pnpm-lock.yaml` | 02-02: RunManager, run API and WebSocket stream |
| `.env.example` | 02-04: Restore CLI login mounts in Docker |
| `README.md` | 02-04: Restore CLI login mounts in Docker |

## Verification
- 02-01 (REQ-05, REQ-07): 6/6 verification commands passed
- 02-02 (REQ-05, REQ-06): 4/4 verification commands passed
- 02-03 (REQ-06, REQ-04): 2/2 verification commands passed
- 02-04 (REQ-05): 6/6 verification commands passed

## Agents
- 02-01: engineering-backend-architect
- 02-02: engineering-backend-architect
- 02-03: engineering-frontend-developer
- 02-04: engineering-infrastructure-devops

## Also Covered
- apps/web/src/App.tsx
- apps/web/src/ws.ts
- apps/web/src/pages/ProjectDetail.tsx
- apps/web/src/pages/RunView.tsx
- apps/web/src/pages/Dashboard.tsx
- apps/web/src/components/StartRunForm.tsx
- apps/web/src/components/RunList.tsx
- apps/web/src/components/LogStream.tsx
- apps/web/src/components/RunStatusBadge.tsx
- apps/web/src/components/ProjectCard.tsx
- docker-compose.yml
- scripts/preflight.sh
- scripts/check-compose.sh
