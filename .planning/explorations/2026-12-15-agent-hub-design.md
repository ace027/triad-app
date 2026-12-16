# Design Exploration — Agent Hub

## Initial Ask
A self-hosted, single-user web app (desktop + mobile PWA) that organizes all coding projects and runs parallel coding agents from an orchestrator chat. Claude and OpenAI (Codex) models are interchangeable through settings. Agents run only through the official CLIs, headless (`claude -p ... --output-format stream-json`, `codex exec --json`), each in its own git worktree, under global and per-persona concurrency caps. Runs on an Ubuntu 24.04 Hyper-V VM, reachable only through Twingate, shipped as `docker-compose.yml`. Phases: 1 skeleton → 2 personas + Codex + worktrees + caps → 3 orchestrator + MCP → 4 new project from chat. Phase 5 (PR previews, GitHub-issue triggers, Triad integration) is out of scope.

## Research Summary
### Facts
- The repo is empty (LICENSE only); there is no prior code.
- `claude -p` supports `--output-format stream-json` (used with `--verbose`), `--mcp-config` (a file or inline JSON), `--allowedTools` with `mcp__<server>__<tool>` names, `--permission-mode`, `--resume <session_id>` and `--permission-prompt-tool`. Sources: [headless docs](https://code.claude.com/docs/en/headless) and the [CLI reference](https://docs.claude.com/en/docs/claude-code/cli-reference).
- `codex exec --json` emits JSONL events: `thread.started`, `turn.started`, `item.completed` (reasoning, command_execution, file_change, mcp_tool_call), `turn.completed` / `turn.failed`, and `error`. Sandbox modes are read-only, workspace-write and danger-full-access. MCP servers are configured in `config.toml`. Sources: [Codex config sample](https://developers.openai.com/es-419/docs/config-file/config-sample) and third-party wrappers on docs.rs.
- A reported issue says MCP tool calls are auto-cancelled in `codex exec` unless the sandbox is bypassed ([openai/codex#24135](https://github.com/openai/codex/issues/24135)).

### Inferences
- A Codex-backed orchestrator is risky until that issue is fixed. Default the orchestrator to Claude; Codex workers are fine.
- The app runs in Docker but the CLIs are logged in on the host. The container therefore needs the CLIs installed plus the host login directories mounted.

### Assumptions
- The flag behaviour above holds for the CLI versions installed. This must be verified on the VM in Phase 1.
- A fine-grained GitHub PAT with repo-create scope is acceptable as `GH_TOKEN`.

## Product Definition
- **Target user:** one developer (the owner), on desktop and phone, over Twingate.
- **Primary outcome:** direct several parallel coding agents across projects from a single chat, with approval gates on project creation and merges.
- **Value proposition:** uses existing subscriptions through the official CLIs; models are a setting, not a code change; every project, run and log lives in one place.
- **Non-goals:** multi-user or teams, public exposure, direct API calls with subscription tokens, Codex as orchestrator (for now), auto-merge, and everything in Phase 5.

## Recommended Approach
**B. Balanced.**
- **Layout:** a pnpm monorepo: `apps/server`, `apps/web`, `packages/shared`.
- **Server:** Fastify + @fastify/websocket; Drizzle + better-sqlite3 (WAL), with a path to Postgres later.
- **Runs:** an in-process RunManager spawns each CLI as a detached child process.
  - Raw JSONL is teed to `data/runs/<id>.jsonl`, parsed into `RunEvent` rows and pushed to WebSocket subscribers.
  - On boot, runs that were live are reconciled to `interrupted`.
  - Concurrency caps are global and per-persona semaphores.
- **Adapters:** one interface in `packages/shared` (`buildArgs`, `parseLine`, `sessionIdFrom`) and one file per provider.
- **Orchestrator:** each chat turn is `claude -p --resume <session_id>`, with the session id stored per chat.
- **MCP:** Streamable HTTP served by Fastify at `/mcp` (official TS SDK), passed with inline `--mcp-config` and a per-run bearer token. Approval-gated tools create an `Approval` row and return "pending".
- **GitHub:** `GH_TOKEN` in `.env`; the `gh` CLI and `gh auth git-credential` are in the image. **Every project gets a private GitHub remote on create.**
- **Merges:** always wait for the user's approval.
- **CLIs:** installed in the image via npm. The host `~/.claude` and `~/.codex` are bind-mounted so the subscription logins are reused. The container runs as the host UID/GID.
- **Auth:** a single password hash in env, an httpOnly SameSite=Strict session cookie and a login rate limit.
- **Network:** the compose file has the app plus a Twingate connector and publishes no ports.

## Alternatives Considered
| Approach | Strengths | Tradeoffs | Decision |
|---|---|---|---|
| A. Conservative: single package, runs in the API process, stdio MCP shim | Fastest to build, easy to debug | A restart kills agents; web and server code mixed; extra MCP hop | Rejected |
| B. Balanced: monorepo, RunManager, HTTP MCP | Clean adapter boundary, logs and state survive restarts, one container | Live runs still die on a container restart; approvals are async | **Chosen** |
| C. Ambitious: separate runner container | Agents survive API deploys; path to multiple VMs | Two services, an internal protocol, split state; overkill for one user | Deferred (B's RunManager can be lifted out later) |

## Feature Scope
### MVP (Phase 1)
- [ ] docker-compose (app + Twingate connector, no published ports); Dockerfile with node 22, git, gh, claude and codex CLIs; runs as the host UID
- [ ] Single-user login (password hash in env, session cookie, rate limit)
- [ ] Projects CRUD: local repo under `data/repos/<slug>` plus a private GitHub remote via `gh`
- [ ] Dashboard: project cards with status and last run
- [ ] Start one Claude worker run on a project (free-text model, prompt), live log stream over WebSocket, cancel (SIGTERM then SIGKILL), runs reconciled after a restart
- [ ] PWA manifest + service worker (API not cached); mobile-first layout

### Later
- [ ] Phase 2: Persona table and editor, Codex adapter, a worktree and branch per run, global and per-persona caps, Settings screen
- [ ] Phase 3: MCP server at `/mcp`, orchestrator chat (global and per project), `spawn_agent` running parallel workers, status chips, approval cards
- [ ] Phase 4: create_project from chat → spec → approval → scaffold + GitHub remote → first tasks dispatched
- [ ] Phase 5 (do not build): PR previews, GitHub-issue triggers, Triad integration

## Experience / Workflow
1. Open the PWA over Twingate and log in.
2. The dashboard shows project cards (status, active agents, last activity).
3. In a project view, start a run (persona, model, task) and watch the live event stream; see the branch and diff when it finishes.
4. (Phase 3+) Chat with the orchestrator, which spawns workers. Status chips update live; approval cards appear inline for project creation, specs and merges.

## Technical Direction
- **Frontend:** React + Vite + Tailwind + vite-plugin-pwa, served as static files by Fastify.
- **Backend:** Node 22 + TypeScript + Fastify; zod schemas shared from `packages/shared`.
- **DB:** SQLite through Drizzle. Phase 1 tables: Project, AgentRun, RunEvent. Persona, ChatMessage and Approval are added in their own phases.
- **Volumes:** `./data` (SQLite, run logs, repos), `~/.claude`, `~/.codex`.
- **Phase 1 acceptance criteria:**
  1. `docker compose up -d` starts the app and the connector, and the host publishes no app port.
  2. Every route except login returns 401 without a session; a wrong password returns 401 and is rate-limited.
  3. Creating a project makes a local repo and a private GitHub remote.
  4. The dashboard lists projects with their last run status.
  5. A Claude run streams its events to the browser within about 1s, and the final status is set.
  6. Cancel works and the status becomes cancelled.
  7. After a restart, logs are still viewable and runs that were live are marked `interrupted`.
  8. Files written to the host are owned by the host UID.
  9. The PWA installs on a phone.

## Open Questions
- **Worker permission mode** (`acceptEdits` vs `bypassPermissions` inside a worktree; Codex sandbox level): decide in Phase 2 together with the persona schema.
- **After an approval**, should the app send the orchestrator a "continue" turn automatically? Proposed yes; settle in Phase 3.
- **CLI flag drift:** verify the real flags and stream event shapes on the VM during Phase 1, and adjust the adapters.
- **Codex orchestrator:** revisit once openai/codex#24135 is resolved.

## Start Input
Agent Hub: a single-user, self-hosted web app/PWA (Twingate-only, docker-compose on Ubuntu 24.04) that runs parallel `claude -p` / `codex exec --json` agents in per-run git worktrees under global and per-persona caps, directed by a Claude orchestrator chat that calls the app's own MCP tools (over HTTP at `/mcp`), with approval gates for project creation and merges (merges always manual). Stack: pnpm monorepo (apps/server Fastify+Drizzle+SQLite, apps/web React+Vite+Tailwind PWA, packages/shared). Every project gets a private GitHub remote via `gh` + `GH_TOKEN`. The CLIs are installed in the image, host `~/.claude` and `~/.codex` are bind-mounted, and the container runs as the host UID. Phases: 1 skeleton (compose, auth, projects CRUD + GitHub remote, dashboard, one Claude run with a live log stream, cancel, restart reconcile, PWA); 2 personas + Codex adapter + worktrees + caps; 3 MCP + orchestrator chat + parallel spawn; 4 new project from chat. Phase 5 is out of scope.
