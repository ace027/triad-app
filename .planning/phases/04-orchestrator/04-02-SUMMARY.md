# Plan 04-02 Summary: MCP server, tokens and app tools

## Result
**Status**: Complete
**Wave**: 2
**Agent**: engineering-ai-engineer
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-ai-engineer | — | 4 | 0 | 4 | mandatory |
| engineering-senior-developer | — | 20 | 5 | 25 | heuristic |
| testing-qa-verification-specialist | — | 12 | 4.83 | 16.83 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: RunManager origin and status hook (done)
- [x] Task 2: MCP server, tokens and tools (done)
- [x] Task 3: MCP tests (done)

## Files Modified
- `apps/server/package.json`
- `apps/server/src/app.ts`
- `apps/server/src/mcp/server.ts`
- `apps/server/src/mcp/tokens.ts`
- `apps/server/src/mcp/tools.ts`
- `apps/server/src/runs/manager.ts`
- `apps/server/test/mcp.test.ts`
- `pnpm-lock.yaml`

## Verification Results
4/4 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test` | 0 | PASS |
| `pnpm --filter @agenthub/server typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/server test -- mcp` | 0 | PASS |

## Key Decisions
- The bearer check runs before the method check, so GET and DELETE with a bad token give 401 and with a valid token give 405.
- tools.ts casts the callback passed to registerTool (`as never`) because the SDK's generic callback type cannot be satisfied by the shared audit wrapper.
- get_project with no projectId and no ctx.projectId returns the tool error project_required.

## Issues Encountered
- The shared AgentRun type has no originChatId field, so the test reads it from the agent_runs row. I did not change packages/shared.
- With the global cap at 1, spawn_agent's queuePosition can be 2 or more, not 1. The first run still has status "queued" while its worktree is being created.

## Escalations
(none)

## Handoff Context
- **Key outputs**: apps/server/package.json; apps/server/src/app.ts; apps/server/src/mcp/server.ts; apps/server/src/mcp/tokens.ts; apps/server/src/mcp/tools.ts; apps/server/src/runs/manager.ts; apps/server/test/mcp.test.ts; pnpm-lock.yaml
- **Decisions made**: The bearer check runs before the method check, so GET and DELETE with a bad token give 401 and with a valid token give 405.; tools.ts casts the callback passed to registerTool (`as never`) because the SDK's generic callback type cannot be satisfied by the shared audit wrapper.; get_project with no projectId and no ctx.projectId returns the tool error project_required.
- **Open questions**: (none)
- **Conventions established**: Plan 04-03: call app.mcpTokens.issue({chatId, projectId}) at the start of a turn and revoke(token) when the process exits. Write the token only into the 0600 per-turn config file. The server name is agenthub, so the tool names are mcp__agenthub__<tool>.; Plan 04-03: use app.runs.onStatus(fn) to feed {kind:'run'} chat stream messages, and filter on the originChatId column of agent_runs.; Tool errors come back as text `code: message`, with the code taken from RunError or ApprovalError.

## Requirements Covered
- REQ-11
- REQ-13

## Token Usage
11 requests, 546149 input tokens (492374 cached), 12332 output tokens, $0.3562
