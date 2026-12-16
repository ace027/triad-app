# Plan 04-04 Summary: Orchestrator chat UI, approval cards and merge button

## Result
**Status**: Complete
**Wave**: 2
**Agent**: engineering-frontend-developer
**Completed**: 2026-12-16

## Agent Selection Rationale

| Candidate | Semantic | Heuristic | Memory | Total | Source |
|-----------|----------|-----------|--------|-------|--------|
| engineering-frontend-developer | — | 8 | 4 | 12 | mandatory |
| engineering-senior-developer | — | 11 | 5 | 16 | heuristic |
| testing-qa-verification-specialist | — | 10 | 4.83 | 14.83 | heuristic |

- **Task type detected**: implementation
- **Confidence**: LOW
- **Adapter**: claude-code
- **Model tier**: sonnet

## Completed Tasks
- [x] Task 1: Chat view and stream (done)
- [x] Task 2: Approval cards and merge button (done)
- [x] Task 3: Routing, project chat and nav badge (done)

## Files Modified
- `apps/web/src/App.tsx`
- `apps/web/src/chatStream.ts`
- `apps/web/src/components/ApprovalCard.tsx`
- `apps/web/src/components/ChatMessage.tsx`
- `apps/web/src/components/ChatView.tsx`
- `apps/web/src/components/Layout.tsx`
- `apps/web/src/components/RunChip.tsx`
- `apps/web/src/pages/Chat.tsx`
- `apps/web/src/pages/ProjectDetail.tsx`
- `apps/web/src/pages/RunView.tsx`

## Verification Results
2/2 verification commands passed (run by Triad after the agent finished).

## Verification Commands
| Command | Exit Code | Result |
|---------|-----------|--------|
| `pnpm --filter @agenthub/web typecheck` | 0 | PASS |
| `pnpm --filter @agenthub/web build` | 0 | PASS |

## Key Decisions
- ChatView takes a `chatPath` prop (/api/chats/global or /api/projects/:id/chat) instead of `chatId`, so it can fetch the chat itself.
- Messages come only from the stream's since=0 replay, not a separate REST load.
- Messages, run chips and approval cards are upserted into one ordered list by seq or id. A reconnect or a merged tool result replaces the item instead of duplicating it.
- On mount, ChatView also fetches GET /api/approvals?chatId= to seed approvals. This is my addition, so pending cards survive a reload. Seeded cards may appear after the replayed messages.
- The nav badge counts pending approvals only. The nav has no separate inbox page.

## Issues Encountered
(none)

## Escalations
(none)

## Handoff Context
- **Key outputs**: apps/web/src/App.tsx; apps/web/src/chatStream.ts; apps/web/src/components/ApprovalCard.tsx; apps/web/src/components/ChatMessage.tsx; apps/web/src/components/ChatView.tsx; apps/web/src/components/Layout.tsx; apps/web/src/components/RunChip.tsx; apps/web/src/pages/Chat.tsx; apps/web/src/pages/ProjectDetail.tsx; apps/web/src/pages/RunView.tsx
- **Decisions made**: ChatView takes a `chatPath` prop (/api/chats/global or /api/projects/:id/chat) instead of `chatId`, so it can fetch the chat itself.; Messages come only from the stream's since=0 replay, not a separate REST load.; Messages, run chips and approval cards are upserted into one ordered list by seq or id. A reconnect or a merged tool result replaces the item instead of duplicating it.; On mount, ChatView also fetches GET /api/approvals?chatId= to seed approvals. This is my addition, so pending cards survive a reload. Seeded cards may appear after the replayed messages.; The nav badge counts pending approvals only. The nav has no separate inbox page.
- **Open questions**: (none)
- **Conventions established**: I guessed the tool message shape. I treat `content` as the tool name and `meta` as the input plus any merged result, and render it as JSON.; The orchestrator error codes I match are `no_orchestrator` and `orchestrator_backend_unsupported`. A 409 shows "The orchestrator is still replying".

## Requirements Covered
- REQ-12
- REQ-13

## Token Usage
11 requests, 549067 input tokens (493338 cached), 15367 output tokens, $0.3916
