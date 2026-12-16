# Phase 3: Personas, Codex and Worktrees -- Context

## Phase Goal
Persona editor and model selection, the Codex adapter, a git worktree and branch per run, global and per-persona concurrency caps, and the Settings screen.

## Requirements Covered
- REQ-07
- REQ-08
- REQ-09
- REQ-10
- REQ-16

## What Already Exists (from prior phases)
- Phase 1: Fastify app (buildApp in apps/server/src/app.ts), auth guard on /api/*, projects CRUD (repos at DATA_DIR/repos/<slug>, branch main), React PWA (App.tsx routes /, /projects/:id, /runs/:id; Layout.tsx header).
- Phase 2: packages/shared runs.ts (AgentRunSchema with personaId/branch/worktreePath columns already present, StartRunInput {task, model}, RunEvent, StreamMessage) and adapter.ts (BackendAdapter {id, buildCommand({task, model, cwd, options}), parseLine}); apps/server/src/adapters/claude.ts + index.ts getAdapter; RunManager (apps/server/src/runs/manager.ts) with start/cancel/subscribe/reconcile/shutdown, a single transition() status writer, an env allowlist, process-group kill, JSONL + run_events storage, a one-active-run-per-project 409 rule, getAdapter('claude') hardcoded, and a model regex check in start(); runs/routes.ts and runs/stream.ts (WebSocket seq resume); tests use test/helpers.ts and fixtures/fake-claude.sh. Web: StartRunForm, RunList, RunView, LogStream, RunStatusBadge, ws.ts.

## Key Design Decisions
- Persona fields: id (uuid), name (unique, 1-60), rolePrompt (<=20000), backend 'claude'|'codex', model (free text, same regex as the Phase 2 run model check: /^[A-Za-z0-9][A-Za-z0-9._:\-\[\]]{0,99}$/), allowedTools (string[] of tool names, each /^[A-Za-z0-9_*:()\- .\/]{1,100}$/, max 50; empty = CLI default), maxParallel (int 1-16), isOrchestrator (bool, at most one persona true), createdAt, updatedAt. Stored in a personas table (allowed_tools as JSON text).
- Seeds, inserted at boot only when the personas table is empty: Orchestrator (claude, 'opus', isOrchestrator, maxParallel 1), Coder (claude, 'sonnet', 3), Scout/Planner (claude, 'haiku', 2), Coder-Alt (codex, 'gpt-5-codex', 2), Reviewer (claude, 'sonnet', 2), each with a short role prompt. Model names are plain strings the user edits.
- Settings table (key/value JSON): globalMaxParallel (int 1-32, default 4). Shown read-only in Settings: DATA_DIR, CLAUDE_BIN, CODEX_BIN, CLAUDE_PERMISSION_MODE, CODEX_SANDBOX.
- Role prompt delivery: claude gets `--append-system-prompt <rolePrompt>` (when non-empty) and `--allowedTools <comma-joined>` (when non-empty). codex gets the prompt `<rolePrompt>\n\n---\n\n<task>` (codex has no system-prompt flag); allowedTools is ignored for codex.
- Codex invocation: `codex exec --json --model <model> --sandbox <CODEX_SANDBOX> --cd <cwd> <prompt>`. CODEX_SANDBOX defaults to workspace-write (env).
- Codex event mapping: thread.started -> system (sessionId thread_id); turn.started -> system; item.completed: agent_message -> assistant_text {text}; reasoning -> skipped; command_execution -> tool_use {id, name:'shell', input:{command}} + tool_result {toolUseId, content: aggregated_output truncated 4000, isError: exit_code !== 0}; file_change -> tool_use {name:'file_change', input:{changes}}; mcp_tool_call -> tool_use {name: server/tool, input: arguments} + tool_result; other item types -> raw; item.started/item.updated -> []; turn.completed -> result {isError:false, usage} with final {isError:false, summary:null}; turn.failed -> result with final {isError:true, summary: error.message}; top-level error -> stderr {text: message}; non-JSON -> raw. When final.summary is null, RunManager uses the last assistant_text (truncated 2000) as the summary (applies to both backends).
- Worktrees replace the one-active-run-per-project rule (removed). Each run gets branch `agent/<first 8 of runId>` and worktree DATA_DIR/worktrees/<projectSlug>/<runId>, created with `git worktree add -b <branch> <path> <base>`, where base is the project's current branch (main). The worktree is created when the run leaves the queue, not at enqueue.
- At run end (any terminal status except interrupted), if the worktree has changes, RunManager commits them on the run branch (`git add -A` then commit with author 'Agent Hub <agenthub@localhost>', message `agent run <id8>: <first line of task, max 72>`). Worktrees and branches are kept for review and merge (Phase 4 merges and cleans up).
- Diff API: GET /api/runs/:id/diff -> {branch, base, worktreePath, stat: string (git diff --stat base...branch), patch: string (git diff base...branch, truncated to 200000 chars with truncated:true)}; 404 when the run has no branch.
- Scheduler: start() inserts the run as queued and calls pump(). pump() starts queued runs FIFO by createdAt while total running < settings.globalMaxParallel and that persona's running < persona.maxParallel; a run that cannot start because its persona is at its cap does not block runs of other personas. pump() is called after start, after every terminal transition (in a finally), after a settings or persona update, and after reconcile. Boot reconcile: running -> interrupted; queued stays queued (recovered).
- StartRunInput becomes {task, personaId (required), model? (override, same regex)}; backend comes from the persona. The orchestrator persona cannot be started as a worker run (400 orchestrator_persona).
- Persona delete: 409 persona_in_use if any queued/running run uses it; otherwise delete (runs keep personaId for history).
- Accessibility for new screens: labelled inputs, keyboard-operable controls, visible focus, aria-live for queue/status updates, contrast >= 4.5:1. States defined: empty persona list, queued (with position), failed, and codex failure surfaced from the stderr event.

## Plan Structure
- **Plan 03-01 (Wave 1)**: Personas and settings: data, seeds and API -- Add personas and settings to shared schemas and the DB with seeds, and expose CRUD and settings endpoints, with tests.
- **Plan 03-02 (Wave 1)**: Codex adapter and persona-aware adapters -- Extend the adapter input with the role prompt and allowed tools, apply them in the claude adapter, and add a codex adapter that builds `codex exec --json` commands and parses its JSONL events into the same normalized events.
- **Plan 03-03 (Wave 2)**: Worktrees, scheduler and diff API -- Run each worker in its own git worktree and branch, start runs through a FIFO scheduler that enforces the global and per-persona caps, commit results to the run branch, and expose the branch diff.
- **Plan 03-04 (Wave 2)**: Personas, Settings and project run UI -- Add the Personas editor and Settings screens, pick a persona (with an optional model override) when starting a run, and show queue position, branch and diff on runs.
