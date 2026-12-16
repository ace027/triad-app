# Plan 04-03 Summary: Orchestrator chat engine and API

## Result
**Status**: Complete
**Wave**: 3
**Agent**: engineering-backend-architect
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-backend-architect | — | 9 | 4.06 | 13.059999999999999 | mandatory |
| engineering-senior-developer | — | 16 | 5 | 21 | heuristic |
| testing-qa-verification-specialist | — | 12 | 4.83 | 16.83 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Claude adapter resume and MCP options (done)
- [x] Task 2: ChatManager, routes and stream (done)
- [x] Task 3: Chat tests (done)

## Files Modified
- `apps/server/src/adapters/claude.ts`
- `apps/server/src/app.ts`
- `apps/server/src/chat/manager.ts`
- `apps/server/src/chat/routes.ts`
- `apps/server/src/chat/stream.ts`
- `apps/server/test/chat.test.ts`
- `apps/server/test/claude-adapter.test.ts`
- `apps/server/test/fixtures/fake-claude.sh`

## Verification Results
5/5 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test` | 0 | PASS |
| `pnpm --filter @agenthub/server test -- claude-adapter` | 0 | PASS |
| `pnpm --filter @agenthub/server typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test -- chat` | 0 | PASS |

## Key Decisions
- The spawn env is allowlisted, so FAKE_CLAUDE_ARGS_OUT and FAKE_CLAUDE_MCP_CALL cannot reach the fake. Chat mode is selected by the task text `chat:<argv-out file>|<tool>|<args json>`, and the tool `sleep` holds a turn open. Auto-continue tasks starting with `[Approval` run as plain chat mode.
- Tool messages use meta `{toolUseId, input, content?, isError?}`, so tool_result can merge by toolUseId.
- The stream sends `{turn}` first, then replays from the DB and subscribes in one synchronous step, so there is no gap and no buffering. A tool message is re-sent with its result under the same seq, so clients replace by seq.
- The stale-session retry triggers when a resumed turn returns an error result whose text matches /session/i. That attempt's error is not persisted. sessionId is cleared and the turn retries once without resume.
- Auto-continue texts that arrive during an active turn are queued and run as one turn when it ends. Cancel clears the queue.
- The MCP URL uses the port from `app.server.address()`, falling back to config.PORT, so tests that listen on port 0 work.

## Issues Encountered
- The shared AgentRun type has no originChatId field, and packages/shared is outside my file list. Manager and test cast to read it. Add `originChatId` to AgentRunSchema if Plan 04-04 needs it typed.

## Escalations
(none)

## Handoff Context
- **Key outputs**: apps/server/src/adapters/claude.ts; apps/server/src/app.ts; apps/server/src/chat/manager.ts; apps/server/src/chat/routes.ts; apps/server/src/chat/stream.ts; apps/server/test/chat.test.ts; apps/server/test/claude-adapter.test.ts; apps/server/test/fixtures/fake-claude.sh
- **Decisions made**: The spawn env is allowlisted, so FAKE_CLAUDE_ARGS_OUT and FAKE_CLAUDE_MCP_CALL cannot reach the fake. Chat mode is selected by the task text `chat:<argv-out file>|<tool>|<args json>`, and the tool `sleep` holds a turn open. Auto-continue tasks starting with `[Approval` run as plain chat mode.; Tool messages use meta `{toolUseId, input, content?, isError?}`, so tool_result can merge by toolUseId.; The stream sends `{turn}` first, then replays from the DB and subscribes in one synchronous step, so there is no gap and no buffering. A tool message is re-sent with its result under the same seq, so clients replace by seq.; The stale-session retry triggers when a resumed turn returns an error result whose text matches /session/i. That attempt's error is not persisted. sessionId is cleared and the turn retries once without resume.; Auto-continue texts that arrive during an active turn are queued and run as one turn when it ends. Cancel clears the queue.; The MCP URL uses the port from `app.server.address()`, falling back to config.PORT, so tests that listen on port 0 work.
- **Open questions**: (none)
- **Conventions established**: Stream messages are {kind:'turn'|'message'|'approval'|'run'}. The web client should replace messages by seq.; Error codes: turn_active (409), orchestrator_backend_unsupported (400), no_orchestrator (404), not_found (404), invalid (400).; POST /api/chats/:id/cancel returns 204, and a cancelled turn adds the system message "Turn cancelled".; Approval decisions add the system message `Approval <kind> approved|rejected`, then an assistant turn starts with the "[Approval ...] Continue." text.

## Requirements Covered
- REQ-11
- REQ-12
- REQ-13

## Token Usage
13 requests, 858508 input tokens (775962 cached), 28291 output tokens, $0.6445
