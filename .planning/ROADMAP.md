# Agent Hub — Roadmap

## Phases

- [x] Phase 1: Foundation (3 plans)
- [x] Phase 2: Run Engine (3 plans)
- [x] Phase 3: Personas, Codex and Worktrees (3 plans)
- [x] Phase 4: Orchestrator (4 plans)
- [ ] Phase 5: New Project from Chat (3 plans)

## Phase Details

### Phase 1: Foundation
**Goal**: A deployable, authenticated app shell: docker-compose with the Twingate connector, login, projects CRUD with a GitHub remote, and the projects dashboard as an installable PWA
**Requirements**: REQ-01, REQ-02, REQ-03, REQ-04, REQ-15
**Recommended Agents**: engineering-infrastructure-devops, engineering-backend-architect, engineering-frontend-developer
**Success Criteria**:
- [ ] docker compose up -d starts the app and the connector, and no app port is published on the host
- [ ] Every API route except login returns 401 without a session; a wrong password returns 401 and is rate-limited
- [ ] Creating a project creates data/repos/<slug> as a git repo with a private GitHub remote; edit and delete work
- [ ] The dashboard lists project cards and works at phone width
- [ ] The PWA manifest and service worker make it installable; API responses are not cached
- [ ] Files written to the host are owned by the host UID
**Plans**: 3

### Phase 2: Run Engine
**Goal**: Run one Claude worker on a project with a live log stream: the adapter interface, the claude adapter, RunManager, JSONL storage and WebSocket streaming, cancel and restart reconcile
**Requirements**: REQ-05, REQ-06, REQ-07
**Recommended Agents**: engineering-backend-architect, engineering-frontend-developer
**Success Criteria**:
- [ ] Starting a run spawns claude -p with stream-json and a free-text model in the project repo
- [ ] Events show in the browser within about 1s of being emitted, and the final status is set
- [ ] Cancel terminates the process group and the status becomes cancelled
- [ ] After a container restart, past logs are viewable and runs that were live show interrupted
- [ ] The adapter interface lives in packages/shared and the claude adapter is a single file
**Plans**: 3

### Phase 3: Personas, Codex and Worktrees
**Goal**: Persona editor and model selection, the Codex adapter, a git worktree and branch per run, global and per-persona concurrency caps, and the Settings screen
**Requirements**: REQ-07, REQ-08, REQ-09, REQ-10, REQ-16
**Recommended Agents**: engineering-backend-architect, engineering-frontend-developer
**Success Criteria**:
- [ ] The five seeded personas are editable (prompt, backend, model, tools, caps)
- [ ] A Codex persona runs through codex exec --json and streams like Claude runs
- [ ] Each run has its own worktree and branch, and parallel runs never share a working tree
- [ ] Runs beyond the global or per-persona cap queue and start when a slot frees
- [ ] The project view shows runs, live logs and branch/diff info
**Plans**: 3

### Phase 4: Orchestrator
**Goal**: The MCP server at /mcp with the app tools, and the orchestrator chat (global and per project) that spawns parallel workers and shows their status and approval cards
**Requirements**: REQ-11, REQ-12, REQ-13
**Recommended Agents**: engineering-ai-engineer, engineering-backend-architect, engineering-frontend-developer
**Success Criteria**:
- [ ] The orchestrator persona's claude session lists and calls the app's MCP tools
- [ ] Chat replies stream, and the conversation resumes after an app restart
- [ ] spawn_agent starts parallel workers within the caps, and status chips update live
- [ ] merge_result raises an approval card and merges only after approval
- [ ] MCP calls without a valid per-session token are rejected
**Plans**: 4

### Phase 5: New Project from Chat
**Goal**: Create and kick off a project entirely from chat: write_spec, approval, scaffold with a GitHub remote, first tasks dispatched
**Requirements**: REQ-13, REQ-14
**Recommended Agents**: engineering-backend-architect, engineering-ai-engineer, project-management-project-shepherd
**Success Criteria**:
- [ ] Asking the orchestrator for a new project produces a spec for review
- [ ] Approving it creates the repo, the GitHub remote and the scaffold
- [ ] The orchestrator then dispatches the first worker tasks, visible in the project view
**Plans**: 3

## Progress

| Phase | Plans | Completed | Status |
|-------|-------|-----------|--------|
| 1 | 4 | 4 | Complete |
| 2 | 4 | 4 | Complete |
| 3 | 4 | 4 | Complete |
| 4 | 4 | 4 | Complete |
| 5 | 3 | 2 | In Progress |
