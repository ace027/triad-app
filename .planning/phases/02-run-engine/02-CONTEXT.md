# Phase 2: Run Engine -- Context

## Phase Goal
Run one Claude worker on a project with a live log stream: the adapter interface, the claude adapter, RunManager, JSONL storage and WebSocket streaming, cancel and restart reconcile.

## Requirements Covered
- REQ-05
- REQ-06
- REQ-07

## What Already Exists (from prior phases)
- Phase 1: pnpm monorepo (apps/server Fastify 5 + Drizzle/better-sqlite3, apps/web React 19 + Vite + Tailwind 4 PWA, packages/shared zod schemas). buildApp(config) in apps/server/src/app.ts registers cookie, rate-limit, authPlugin (guards every /api/* except /api/health and /api/auth/login) and projectRoutes. config.ts loadConfig(env). db/client.ts openDb runs drizzle migrations from apps/server/drizzle. Tests use apps/server/test/helpers.ts (temp DATA_DIR, login cookie) with vitest + app.inject. Projects live at DATA_DIR/repos/<slug>.
- Phase 1 review removed the ~/.claude, ~/.claude.json and ~/.codex bind mounts (and HOST_HOME) from docker-compose.yml; this phase restores them.

## Key Design Decisions
- Board quick-assess constraints: every event has a per-run monotonic seq; WebSocket resume with ?since=<seq> replays from the DB and then goes live with no gap; one run state machine owned by RunManager; the child runs in its own process group and cancel is SIGTERM to the group, then SIGKILL after RUN_KILL_GRACE_MS (5000); the child gets a minimal allowlisted environment; reconcile is tested.
- Run statuses: queued -> running -> succeeded | failed | cancelled; running|queued at boot -> interrupted. Only RunManager.transition() writes status, and terminal statuses never change.
- Phase 2 allows one active (queued/running) run per project, because runs share the project's working tree until worktrees arrive in Phase 3. A second start returns 409 run_active.
- Claude invocation: `claude -p <task> --output-format stream-json --verbose --model <model> --permission-mode <CLAUDE_PERMISSION_MODE>` with cwd = project repoPath. CLAUDE_PERMISSION_MODE defaults to acceptEdits (assumed; Phase 3 moves this onto personas). The binary comes from CLAUDE_BIN (default 'claude').
- Child env allowlist: PATH, HOME, LANG, LC_ALL, TERM, TZ, USER plus NO_COLOR=1. SESSION_SECRET, AUTH_PASSWORD_HASH and GH_TOKEN are never passed.
- Storage: raw stdout lines are appended to DATA_DIR/runs/<runId>.jsonl; parsed events go to the run_events table (runId, seq, ts, type, payload JSON). stderr lines become events of type 'stderr'. A non-JSON stdout line becomes type 'raw'.
- Normalized event types: system, assistant_text, tool_use, tool_result, result, stderr, raw, status. The payload always keeps the original parsed JSON under `raw` when there is one.
- Final status: a `result` event with is_error=false and exit code 0 -> succeeded; anything else -> failed; a cancel request always wins -> cancelled. summary = result text truncated to 2000 chars; sessionId from the system init or result event.
- WebSocket: GET /api/runs/:id/stream?since=<seq> via @fastify/websocket (new dependency, decided here), guarded by the existing auth hook. Server messages are JSON {kind:'event', event: RunEvent} | {kind:'status', run: AgentRun}. To avoid a gap: subscribe to the bus first and buffer, replay rows with seq > since from the DB, then flush buffered events with seq > last replayed seq, then stream live.
- Models are free text; the web form defaults to 'sonnet' (a CLI alias), with no list in code.
- Docker: the login mounts come back as long-syntax binds with create_host_path false, plus HOST_HOME; CLAUDE_BIN and CLAUDE_PERMISSION_MODE are added to the app's env allowlist.

## Plan Structure
- **Plan 02-01 (Wave 1)**: Run model, adapter interface and claude adapter -- Define the shared run and event types, the backend adapter interface, the claude adapter that builds args and parses stream-json, the run tables with a migration, and the new config keys.
- **Plan 02-02 (Wave 2)**: RunManager, run API and WebSocket stream -- Spawn the CLI per run in its own process group, store raw and parsed events, stream them over an authenticated WebSocket with seq resume, support cancel, and reconcile live runs to interrupted at boot.
- **Plan 02-03 (Wave 2)**: Run UI: start, live log, cancel -- From a project, start a Claude run (task + free-text model), list its runs, and open a run view that streams events live over the WebSocket with cancel; the dashboard shows active runs per project.
- **Plan 02-04 (Wave 2)**: Restore CLI login mounts in Docker -- Bring back the host ~/.claude, ~/.claude.json and ~/.codex mounts so the containerized CLIs use the host subscriptions, and pass the new run config through the env allowlist.
