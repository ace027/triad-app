# Phase 5: New Project from Chat -- Context

## Phase Goal
Create and kick off a project entirely from chat: write_spec, approval, scaffold with a GitHub remote, first tasks dispatched.

## Requirements Covered
- REQ-13
- REQ-14

## What Already Exists (from prior phases)
- Phase 4: MCP server (apps/server/src/mcp/server.ts, tools.ts with list_projects, get_project, create_project -> approval, write_spec (writes projects.spec directly), spawn_agent, get_agent_status, get_agent_output, cancel_agent, merge_result -> approval; project-scoped chats restricted to their project), ApprovalService (apps/server/src/approvals/service.ts: createMergeRequest, createProjectRequest({name, description}), decide, recover, onChange/onDecided; kinds create_project|merge_result), merge.ts mergeRunBranch, ChatManager (apps/server/src/chat/manager.ts: turns as claude --resume with a per-turn MCP token file; auto-continue text at line ~191 currently embeds JSON.stringify(result); allowedTools at ~283 merges persona.allowedTools), chat UI (ChatView, ApprovalCard, RunChip). projects service createService(db, config).create({name, description}) does git init + README commit + gh repo create --push with rollback on failure. projects table has a spec column (not yet in the shared ProjectSchema). Seeded Orchestrator persona prompt in apps/server/src/personas/seed.ts.

## Key Design Decisions
- Phase 4 security carry-overs are implemented first (plan 01): merge preflight (current branch == base, clean tree; reasons base_changed / dirty_tree), merging headSha, git env GIT_CONFIG_GLOBAL=/dev/null + GIT_CONFIG_NOSYSTEM=1 + -c core.sshCommand=ssh -c protocol.ext.allow=never for merge and push, refusal (reason unsafe_repo_config) when `git config --local --get-regexp '^(merge\..*\.driver|filter\..*)$'` returns anything; the orchestrator's allowedTools always drop Bash, Write, Edit, MultiEdit, NotebookEdit; the auto-continue text is `[Approval <id> (<kind>) is now <status>. Call get_approval for details.] Continue.`; a new MCP tool get_approval(approvalId) returns the approval (restricted to approvals of the calling chat, or any for the global chat).
- create_project MCP input becomes {name, description, stack? (free text <=80), spec? (markdown <=50000), firstTasks? (array of {persona, task}, max 10)}. The approval payload also stores the computed slug and repo visibility 'private' so the card shows the exact repo name.
- Atomic scaffold: projects service create accepts optional scaffold {spec?, stack?}; the files are written before the initial commit so a project is one commit and one push, using the existing rollback (folder removed, no row) when gh fails. Scaffold files: README.md (as now), SPEC.md when spec is given, and .gitignore chosen by stack keyword (contains 'node'|'react'|'typescript'|'next' -> node_modules/, dist/, .env; 'python'|'django'|'fastapi' -> __pycache__/, .venv/, .env; 'go' -> bin/, .env; otherwise .env). projects.spec is set from spec.
- Dispatch happens only after execution: the approval result holds {projectId, firstTasks}; the orchestrator reads it with get_approval and calls spawn_agent per task. The app does not auto-spawn. The orchestrator instructions describing this flow are appended to every orchestrator turn's system prompt by ChatManager (so existing installs get them) and are also in the seeded Orchestrator role prompt.
- write_spec(projectId, markdown) becomes approval-gated (kind write_spec, payload {projectId, markdown}). On approve: projects.spec is updated and SPEC.md is committed on the project's main checkout with the hardened git env, requiring the checkout to be clean and on its default branch (else failed with dirty_tree / base_changed). Reject leaves everything unchanged; the orchestrator may submit a revised spec (a new approval).
- Approvals stay single-use (Phase 4). A failed create_project leaves no folder and no row and the approval is failed with the error code, so a retry is a new request.
- ProjectSchema in shared gains spec: string|null.
- Skipped as not required (lean): a status timeline in the project view (the chat already shows approvals and run chips).

## Plan Structure
- **Plan 05-01 (Wave 1)**: Security hardening carried from Phase 4 -- Harden merges against branch drift and repo-defined git drivers, keep the orchestrator from inheriting editing tools, and stop passing raw approval results into prompts (with a get_approval tool instead).
- **Plan 05-02 (Wave 2)**: New project from chat: gated spec, atomic scaffold, dispatch -- Let the orchestrator propose a project with spec, stack and first tasks in one approval, create it atomically with its GitHub remote on approval, gate spec writes, and instruct the orchestrator to dispatch the first tasks after creation.
- **Plan 05-03 (Wave 3)**: New-project and spec approval UI -- Show create_project and write_spec approvals with everything the user needs to decide, and show the project spec on the project page.
