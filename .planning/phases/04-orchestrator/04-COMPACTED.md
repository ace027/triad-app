---
phase: 04-orchestrator
compacted: 2026-12-16
original_summaries: [04-01-SUMMARY.md, 04-02-SUMMARY.md, 04-03-SUMMARY.md, 04-04-SUMMARY.md]
requirements_satisfied: [REQ-13, REQ-11, REQ-12]
---

# Phase 4: Orchestrator — Compacted Summary

## Deliverables
- 04-01 Approvals, merge and chat data layer (Complete with Warnings): apps/server/drizzle/0004_flippant_joystick.sql, apps/server/drizzle/meta/0004_snapshot.json, apps/server/drizzle/meta/_journal.json, apps/server/src/app.ts, apps/server/src/approvals/merge.ts, apps/server/src/approvals/routes.ts, apps/server/src/approvals/service.ts, apps/server/src/db/schema.ts, apps/server/src/runs/routes.ts, apps/server/src/runs/worktree.ts, apps/server/test/approvals.test.ts, packages/shared/src/approvals.ts, packages/shared/src/chat.ts, packages/shared/src/index.ts
- 04-02 MCP server, tokens and app tools (Complete): apps/server/package.json, apps/server/src/app.ts, apps/server/src/mcp/server.ts, apps/server/src/mcp/tokens.ts, apps/server/src/mcp/tools.ts, apps/server/src/runs/manager.ts, apps/server/test/mcp.test.ts, pnpm-lock.yaml
- 04-03 Orchestrator chat engine and API (Complete): apps/server/src/adapters/claude.ts, apps/server/src/app.ts, apps/server/src/chat/manager.ts, apps/server/src/chat/routes.ts, apps/server/src/chat/stream.ts, apps/server/test/chat.test.ts, apps/server/test/claude-adapter.test.ts, apps/server/test/fixtures/fake-claude.sh
- 04-04 Orchestrator chat UI, approval cards and merge button (Complete): apps/web/src/App.tsx, apps/web/src/chatStream.ts, apps/web/src/components/ApprovalCard.tsx, apps/web/src/components/ChatMessage.tsx, apps/web/src/components/ChatView.tsx, apps/web/src/components/Layout.tsx, apps/web/src/components/RunChip.tsx, apps/web/src/pages/Chat.tsx, apps/web/src/pages/ProjectDetail.tsx, apps/web/src/pages/RunView.tsx

## Decisions
- 04-01: createMergeRequest is async and returns Promise<Approval>, because it runs git rev-parse.
- 04-01: Stale pending approvals are set to expired in the database when they are read, with no onChange event.
- 04-01: decide claims the row with an atomic UPDATE ... WHERE status='pending', so concurrent approves cannot both run.
- 04-02: The bearer check runs before the method check, so GET and DELETE with a bad token give 401 and with a valid token give 405.
- 04-02: tools.ts casts the callback passed to registerTool (`as never`) because the SDK's generic callback type cannot be satisfied by the shared audit wrapper.
- 04-02: get_project with no projectId and no ctx.projectId returns the tool error project_required.
- 04-03: The spawn env is allowlisted, so FAKE_CLAUDE_ARGS_OUT and FAKE_CLAUDE_MCP_CALL cannot reach the fake. Chat mode is selected by the task text `chat:<argv-out fil
- 04-03: Tool messages use meta `{toolUseId, input, content?, isError?}`, so tool_result can merge by toolUseId.
- 04-03: The stream sends `{turn}` first, then replays from the DB and subscribes in one synchronous step, so there is no gap and no buffering. A tool message is re-sent
- 04-04: ChatView takes a `chatPath` prop (/api/chats/global or /api/projects/:id/chat) instead of `chatId`, so it can fetch the chat itself.
- 04-04: Messages come only from the stream's since=0 replay, not a separate REST load.
- 04-04: Messages, run chips and approval cards are upserted into one ordered list by seq or id. A reconnect or a merged tool result replaces the item instead of duplica

## Conventions and Open Questions
- 04-01 convention: app.approvals exposes createMergeRequest(runId, chatId), createProjectRequest({name, description}, chatId), list, get, decide, onDecided and onChange.
- 04-01 convention: ApprovalError(statusCode, code) is exported from /home/user/triad-app/apps/server/src/approvals/service.ts. Routes outside approvalRoutes must handle it themsel
- 04-01 convention: git(config, args) is exported from /home/user/triad-app/apps/server/src/runs/worktree.ts and always passes core.fsmonitor=false.
- 04-02 convention: Plan 04-03: call app.mcpTokens.issue({chatId, projectId}) at the start of a turn and revoke(token) when the process exits. Write the token only into the 0600 pe
- 04-02 convention: Plan 04-03: use app.runs.onStatus(fn) to feed {kind:'run'} chat stream messages, and filter on the originChatId column of agent_runs.
- 04-02 convention: Tool errors come back as text `code: message`, with the code taken from RunError or ApprovalError.
- 04-03 convention: Stream messages are {kind:'turn'|'message'|'approval'|'run'}. The web client should replace messages by seq.
- 04-03 convention: Error codes: turn_active (409), orchestrator_backend_unsupported (400), no_orchestrator (404), not_found (404), invalid (400).
- 04-03 convention: POST /api/chats/:id/cancel returns 204, and a cancelled turn adds the system message "Turn cancelled".
- 04-04 convention: I guessed the tool message shape. I treat `content` as the tool name and `meta` as the input plus any merged result, and render it as JSON.
- 04-04 convention: The orchestrator error codes I match are `no_orchestrator` and `orchestrator_backend_unsupported`. A 409 shows "The orchestrator is still replying".

## Files Modified
| File | Change |
|------|--------|
| `apps/server/drizzle/0004_flippant_joystick.sql` | 04-01: Approvals, merge and chat data layer |
| `apps/server/drizzle/meta/0004_snapshot.json` | 04-01: Approvals, merge and chat data layer |
| `apps/server/drizzle/meta/_journal.json` | 04-01: Approvals, merge and chat data layer |
| `apps/server/src/app.ts` | 04-01: Approvals, merge and chat data layer |
| `apps/server/src/approvals/merge.ts` | 04-01: Approvals, merge and chat data layer |
| `apps/server/src/approvals/routes.ts` | 04-01: Approvals, merge and chat data layer |
| `apps/server/src/approvals/service.ts` | 04-01: Approvals, merge and chat data layer |
| `apps/server/src/db/schema.ts` | 04-01: Approvals, merge and chat data layer |
| `apps/server/src/runs/routes.ts` | 04-01: Approvals, merge and chat data layer |
| `apps/server/src/runs/worktree.ts` | 04-01: Approvals, merge and chat data layer |
| `apps/server/test/approvals.test.ts` | 04-01: Approvals, merge and chat data layer |
| `packages/shared/src/approvals.ts` | 04-01: Approvals, merge and chat data layer |
| `packages/shared/src/chat.ts` | 04-01: Approvals, merge and chat data layer |
| `packages/shared/src/index.ts` | 04-01: Approvals, merge and chat data layer |
| `apps/server/package.json` | 04-02: MCP server, tokens and app tools |
| `apps/server/src/app.ts` | 04-02: MCP server, tokens and app tools |
| `apps/server/src/mcp/server.ts` | 04-02: MCP server, tokens and app tools |
| `apps/server/src/mcp/tokens.ts` | 04-02: MCP server, tokens and app tools |
| `apps/server/src/mcp/tools.ts` | 04-02: MCP server, tokens and app tools |
| `apps/server/src/runs/manager.ts` | 04-02: MCP server, tokens and app tools |
| `apps/server/test/mcp.test.ts` | 04-02: MCP server, tokens and app tools |
| `pnpm-lock.yaml` | 04-02: MCP server, tokens and app tools |
| `apps/server/src/adapters/claude.ts` | 04-03: Orchestrator chat engine and API |
| `apps/server/src/app.ts` | 04-03: Orchestrator chat engine and API |
| `apps/server/src/chat/manager.ts` | 04-03: Orchestrator chat engine and API |
| `apps/server/src/chat/routes.ts` | 04-03: Orchestrator chat engine and API |
| `apps/server/src/chat/stream.ts` | 04-03: Orchestrator chat engine and API |
| `apps/server/test/chat.test.ts` | 04-03: Orchestrator chat engine and API |
| `apps/server/test/claude-adapter.test.ts` | 04-03: Orchestrator chat engine and API |
| `apps/server/test/fixtures/fake-claude.sh` | 04-03: Orchestrator chat engine and API |
| `apps/web/src/App.tsx` | 04-04: Orchestrator chat UI, approval cards and merge button |
| `apps/web/src/chatStream.ts` | 04-04: Orchestrator chat UI, approval cards and merge button |
| `apps/web/src/components/ApprovalCard.tsx` | 04-04: Orchestrator chat UI, approval cards and merge button |
| `apps/web/src/components/ChatMessage.tsx` | 04-04: Orchestrator chat UI, approval cards and merge button |
| `apps/web/src/components/ChatView.tsx` | 04-04: Orchestrator chat UI, approval cards and merge button |
| `apps/web/src/components/Layout.tsx` | 04-04: Orchestrator chat UI, approval cards and merge button |
| `apps/web/src/components/RunChip.tsx` | 04-04: Orchestrator chat UI, approval cards and merge button |
| `apps/web/src/pages/Chat.tsx` | 04-04: Orchestrator chat UI, approval cards and merge button |
| `apps/web/src/pages/ProjectDetail.tsx` | 04-04: Orchestrator chat UI, approval cards and merge button |
| `apps/web/src/pages/RunView.tsx` | 04-04: Orchestrator chat UI, approval cards and merge button |

## Verification
- 04-01 (REQ-13): 4/4 verification commands passed
- 04-02 (REQ-11, REQ-13): 4/4 verification commands passed
- 04-03 (REQ-11, REQ-12, REQ-13): 5/5 verification commands passed
- 04-04 (REQ-12, REQ-13): 2/2 verification commands passed

## Agents
- 04-01: engineering-backend-architect
- 04-02: engineering-ai-engineer
- 04-03: engineering-backend-architect
- 04-04: engineering-frontend-developer

## Also Covered
- apps/server/test/fixtures/fake-gh.sh
