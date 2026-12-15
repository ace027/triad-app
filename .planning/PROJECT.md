# Agent Hub

## What This Is
A self-hosted, single-user web app and PWA that keeps coding projects organized and runs parallel coding agents (the claude and codex CLIs, headless) from an orchestrator chat. It runs in docker-compose on an Ubuntu VM and is reachable only through Twingate. Models are free-text settings, so a new Claude or OpenAI model is a configuration change.

## Core Value
Direct many parallel coding agents across all projects from one chat, using existing Claude Max and ChatGPT subscriptions through the official CLIs, with approval gates on project creation and merges.

## Who It's For
One developer (the owner), on desktop and phone, connected through Twingate.

## Requirements

### Validated
(None yet — ship to validate)

### Active
- REQ-01: Ships as docker-compose.yml (app + Twingate connector container) on Ubuntu 24.04; no ports exposed publicly
- REQ-02: App-level single-user login (password hash in env, session cookie, login rate limit) in addition to Twingate
- REQ-03: Projects CRUD; every project is a local git repo with a private GitHub remote created via gh and GH_TOKEN
- REQ-04: Projects dashboard with cards showing status, active agents and last activity
- REQ-05: Agents run only through the official CLIs headless (claude -p --output-format stream-json --model <m>; codex exec --json --model <m>); no direct API use of subscription tokens
- REQ-06: Run output is parsed as JSON lines, stored (RunEvent + raw log file) and streamed live to the browser over WebSocket; runs can be cancelled; runs live at restart become interrupted
- REQ-07: Backend adapter interface with claude and codex implementations; a new provider is one adapter
- REQ-08: Personas (name, rolePrompt, backend, free-text model, allowedTools, maxParallel, isOrchestrator) editable in the UI; seeded Orchestrator, Coder, Scout/Planner, Coder-Alt (Codex), Reviewer
- REQ-09: Every worker run gets its own git worktree and branch
- REQ-10: Global and per-persona concurrency caps, configurable in Settings
- REQ-11: Orchestrator agent session connected to the app's MCP server (list_projects, get_project, create_project, write_spec, spawn_agent, get_agent_status, get_agent_output, cancel_agent, merge_result)
- REQ-12: Orchestrator chat (global and per project) with streamed replies, inline approval cards and agent status chips
- REQ-13: create_project and merge_result require approval in the UI; merges always wait for the user
- REQ-14: New project from chat: spec, approval, repo scaffold with GitHub remote, first tasks dispatched
- REQ-15: Mobile-first responsive UI, installable as a PWA
- REQ-16: Project view: spec, task list, running and finished agents, live log per agent, diff/branch info

### Out of Scope
- Multi-user accounts or teams
- Public exposure outside Twingate
- Using subscription OAuth tokens directly against provider APIs, or spoofing clients
- Codex as orchestrator (blocked by openai/codex#24135 until fixed)
- Auto-merge after Reviewer approval
- PR preview environments, GitHub-issue triggers, Triad integration (later phase)
- Separate runner service (deferred; RunManager can be lifted out later)

## Constraints
- Ubuntu Server 24.04 Hyper-V VM, about 8 vCPU / 16-24 GB RAM / 200 GB disk
- Remote access only through Twingate
- Everything ships as docker-compose
- The claude and codex CLIs are installed in the image; host ~/.claude and ~/.codex are bind-mounted for the subscription logins; the container runs as the host UID/GID
- Model names are plain strings; no code change for a new model
- Easy to move from SQLite to Postgres later

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Approach B: pnpm monorepo (apps/server, apps/web, packages/shared) in one container | A clean adapter boundary and logs/state survive restarts without a second service; a runner can be split out later | Pending |
| Fastify + @fastify/websocket, Drizzle + better-sqlite3 (WAL) | Mature plugins for WebSocket, cookies and static files; typed SQL without an engine binary; Postgres path available | Pending |
| React + Vite + Tailwind + vite-plugin-pwa | The suggested stack; light and simple to make an installable PWA | Pending |
| MCP over Streamable HTTP at /mcp with a per-session bearer token, passed by inline --mcp-config | No stdio shim process; the server knows which chat or run is calling | Pending |
| Orchestrator turns use claude -p --resume <session_id> | Claude keeps the transcript in the mounted ~/.claude, so chats survive restarts | Pending |
| Orchestrator defaults to Claude | codex exec auto-cancels MCP tool calls without a sandbox bypass (openai/codex#24135) | Pending |
| Every project gets a private GitHub remote via gh with GH_TOKEN from .env | The user's choice; GH_TOKEN is simpler to rotate than mounting gh config | Pending |
| Merges always wait for user approval | The user's choice | Pending |
| Approval-gated MCP tools return pending and create an Approval row | No blocking tool calls; the orchestrator learns the outcome on its next turn | Pending |

## Architecture Influences
Browser/PWA -(Twingate)-> Fastify app (REST + WebSocket + static web + /mcp). The app holds SQLite (projects, personas, runs, run events, chat, approvals) and an in-process RunManager. The RunManager spawns the claude and codex CLIs through adapters, in per-run git worktrees, under concurrency semaphores. Raw JSONL output goes to data/runs/<id>.jsonl. The orchestrator is a claude session that calls the app's MCP tools.

---
*Last updated: 2026-12-15 after initialization*
