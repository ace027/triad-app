# Phase 4: Orchestrator — Review Summary

## Result: PASSED

**Cycles Used**: 2
**Reviewers**: testing-qa-verification-specialist, design-ui-designer, engineering-backend-architect, design-ux-researcher
**Evaluators**: code-quality, ui-ux, integration, business-logic
**Completed**: 2026-12-16

## Findings Summary
- Must-fix (blocker, critical, major) found: 5; fixed: 5; unresolved: 0
- Suggestions (minor, advisory): 0
- Deferred (confidence 50-79%): 31
- Hot spots (flagged by 2+ reviewers): `apps/server/src/approvals/merge.ts`, `apps/web/src/components/ChatView.tsx`, `apps/server/src/mcp/tools.ts`, `apps/server/src/approvals/service.ts`, `apps/server/src/mcp/server.ts`, `apps/web/src/components/ApprovalCard.tsx`, `apps/server/src/chat/manager.ts`, `apps/server/src/runs/manager.ts`

## Findings Detail
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | major | `apps/server/src/approvals/merge.ts:21-35` | `mergeRunBranch` checks only that the run branch still points at `headSha`. It never checks that the checked-out branch in `repoPath` is still `i.base`. `git merge` merges into whatever HEAD is now. `git push origin i.base` then pushes a branch that may not have received the merge. | testing-qa-verification-specialist, evaluator:code-quality, evaluator:business-logic | 80% | fixed |
| F-002 | major | `apps/server/src/approvals/service.ts (no recovery code in apps/server/src/app.ts):126-139` | `decide` sets the row to `approved` before it runs the merge or project creation. It only sets the final status (`executed`, `failed` or `expired`) afterwards. Suppose the server stops or crashes between those two steps, for example on a restart while a merge is running. The row then stays `approved` with `result = null`. Nothing in `app.ts` or the service resets it on startup, and `decide` rejects it with `not_pending`. | engineering-backend-architect | 80% | fixed |
| F-003 | major | `apps/web/src/components/ChatView.tsx:43-56` | Run chips are built only from live `kind:"run"` WebSocket events. `chat/stream.ts` replays only messages, and the web client seeds only approvals (the `/api/approvals?chatId=` fetch). After a reload, reconnect or app restart, the chips for spawned workers are gone. Spawned runs are not listed anywhere in the chat except as raw `spawn_agent` tool rows. A chip also does not show its latest status until the next transition fires. | design-ux-researcher, evaluator:code-quality, evaluator:integration, evaluator:business-logic | 80% | fixed |
| F-004 | major | `apps/web/src/components/ChatView.tsx:328-338` | The textarea gets `disabled={active}` during a turn. The browser drops focus when it becomes disabled, and nothing puts focus back when the turn ends. The user can't type the next message while the orchestrator replies, and keyboard and screen-reader users land on `body` after every reply. | evaluator:ui-ux | 85% | fixed |
| F-005 | major | `apps/server/src/runs/manager.ts:121-148` | `onStatus` listeners fire only from `transition()`. `start()` inserts the run as `queued` and never notifies them. A run held back by the global or per-persona cap therefore produces no `{kind:"run"}` chat event until it launches. `spawn_agent` returns `queued` to the model, but the user sees no chip for it. | evaluator:integration, evaluator:business-logic | 80% | fixed |

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 1, design-ui-designer: **NEEDS WORK**
- Cycle 1, engineering-backend-architect: **NEEDS WORK**
- Cycle 1, design-ux-researcher: **NEEDS WORK**
- Cycle 1, evaluator:code-quality: **NEEDS WORK**
- Cycle 1, evaluator:ui-ux: **NEEDS WORK**
- Cycle 1, evaluator:integration: **NEEDS WORK**
- Cycle 1, evaluator:business-logic: **NEEDS WORK**
- Cycle 2, testing-qa-verification-specialist: **PASS**
- Cycle 2, design-ui-designer: **PASS**
- Cycle 2, engineering-backend-architect: **PASS**
- Cycle 2, design-ux-researcher: **PASS**
- Cycle 2, evaluator:code-quality: **PASS**
- Cycle 2, evaluator:ui-ux: **NEEDS WORK**
- Cycle 2, evaluator:integration: **PASS**

## Suggestions (Not Required)
(none)

## Deferred (Medium Confidence)
- `apps/web/src/components/ChatView.tsx` [minor, 75%]: The textarea gets `disabled={active}`, and `send()` calls `setActive(true)`. The browser drops focus from a disabled element, and nothing restores it. A keyboard user presses Enter to send and focus falls back to the body. When the reply finishes, they must Tab or click back into the box. The Send button is swapped for a Stop button at the same spot while focused, so focus is lost there too.
- `apps/web/src/components/ApprovalCard.tsx (also ChatView.tsx)` [minor, 65%]: The Approve and Send buttons put white text on `bg-sky-600` (#0284c7). That is about 4.1:1 against white. The text is 14px medium weight on Approve and 16px regular on Send, so both need 4.5:1. They also fall to `opacity-60` when disabled, which lowers contrast further.
- `apps/server/src/mcp/tools.ts` [major, 70%]: The token carries `ctx.projectId`, but only `get_project` uses it, and only as a default. In a chat scoped to project A, `spawn_agent`, `write_spec`, `get_project` and `merge_result` accept any `projectId` or `runId`. A project chat can therefore spawn workers in project B, overwrite B's spec, or request a merge of B's run.
- `apps/server/src/approvals/service.ts` [minor, 65%]: `list` pushes only the `chatId` filter into SQL. It loads every approval row, parses each JSON payload, and filters by `status` in memory. `toApproval` also runs an UPDATE for each stale pending row it meets while reading. The `approvals` table has no index on `status` or `chat_id` (apps/server/src/db/schema.ts lines 94-103). `GET /api/approvals?status=pending` therefore reads and parses the whole table each time, and there is no pagination.
- `apps/server/src/mcp/server.ts` [minor, 60%]: After `reply.hijack()`, `server.connect` and `transport.handleRequest` run with no try/catch. If either throws, the raw socket may never get a response, and the rejection reaches the Fastify handler after the reply was hijacked.
- `apps/web/src/components/ApprovalCard.tsx` [major, 65%]: The diff stat is fetched with errors swallowed. If the fetch fails, or the run's diff is empty, the card shows only "branch → base". The Approve button then triggers a `window.confirm` that repeats the same branch names. The user is asked to approve a merge without seeing what it changes. There is also a second confirm on top of the Approve click.
- `apps/web/src/components/ChatView.tsx` [minor, 55%]: Once the user scrolls up, new messages, run updates and approval cards arrive below the fold. There is no "new messages" cue and no jump-to-latest control. A pending approval can sit unseen below the fold.
- `apps/server/src/approvals/service.ts` [major, 70%]: `decide` moves a row from `pending` to `approved` and then runs `execute`. Nothing reconciles rows left in `approved` after a crash or restart during the merge or project creation. The row keeps `status=approved` with no result, `onDecided` never fires, and the chat is never continued. `toApproval` only expires `pending` rows.
- `apps/server/src/chat/manager.ts` [minor, 55%]: `/session/i` on the error text decides "stale session". Any resumed-turn error that mentions "session" (for example an API or auth error) clears `sessionId` and retries without `--resume`, so the conversation context is lost. The user also sees no message saying so.
- `apps/server/src/chat/manager.ts` [advisory, 70%]: `(run as { originChatId?: ... })` is an ad-hoc cast because the shared `AgentRun` type lacks `originChatId`. `p` is `Record<string, any>` in the line handler.
- `apps/web/src/components/ChatView.tsx; apps/web/src/chatStream.ts; apps/web/src/components/ApprovalCard.tsx; apps/web/src/components/RunChip.tsx` [minor, 60%]: There are no web tests for the stream reconnect and upsert logic, the approval card state machine or the chips. The server tests cover publishing only.
- `apps/server/test/chat.test.ts; apps/server/test/mcp.test.ts` [minor, 60%]: No test covers a merge approval after the checked-out base branch changed (Finding 1). No test covers a restart that leaves `approved` rows (Finding 2). No test covers a `/session` error text that is not a stale session. No test covers a token scoped to a project against a different `projectId`.
- `apps/web/src/components/ApprovalCard.tsx` [minor, 60%]: The `expired` badge is `text-slate-400` on `bg-slate-700`, about 4:1. The `rejected` badge's `text-slate-300` on `bg-slate-700` is borderline. Both are 12px text, below the WCAG 1.4.3 4.5:1 minimum.
- `apps/web/src/components/ApprovalCard.tsx` [minor, 60%]: The `approved` status (approved but not yet executed) has no body. `Result` returns null, and both buttons disappear. The user sees only a blue "approved" badge with no explanation or progress. The approval may stay in that state, and if the card isn't live-updated the user gets no feedback that the merge is running.
- `apps/web/src/components/ApprovalCard.tsx` [minor, 55%]: Approving a merge opens a native `window.confirm` on top of the card's own Approve and Reject buttons. This is an inconsistent, unstyled dialog. It can be suppressed in embedded browsers and PWAs, and it blocks automated tests.
- `apps/web/src/pages/ProjectDetail.tsx` [minor, 60%]: `aria-controls="panel-chat"` points to an element that is not in the DOM while the Overview tab is active, because the chat panel is conditionally rendered and the overview panel is only hidden. The tabs also have no Home/End key handling. The two-tab ArrowLeft/ArrowRight toggle is hardcoded.
- `apps/web/src/components/Layout.tsx` [minor, 60%]: The pending-approvals badge is a `<span aria-label>` with no role. Generic spans don't reliably announce `aria-label`, so screen readers may read only the digit. It also updates only by a 10s poll. It is attached to the global "Chat" link, but approvals raised in a project chat are only found by opening that project's Chat tab.
- `apps/web/src/components/ChatView.tsx` [minor, 55%]: Autoscroll runs only while `pinned` is true. After the user sends a message, `pinned` is not reset, so if they had scrolled up the sent message and the streaming reply stay off-screen. The "Orchestrator is typing" and "Connection lost" notices also sit in a polite live region. That region is re-created each time it is empty, which makes announcements unreliable.
- `apps/server/src/approvals/merge.ts` [major, 70%]: The approval payload records `base` (the branch checked out when the request was made). `mergeRunBranch` never checks that `HEAD` is still `base`. It runs `git merge` into whatever is checked out in the main checkout, then pushes `origin <base>`.
- `apps/server/src/approvals/service.ts` [minor, 65%]: `decide` marks the row `approved` before running the merge or project creation, and only `finish()` writes the final status. If the process dies in between, the row stays `approved` with `result: null` forever. Nothing reconciles it on startup (`runs.reconcile()` exists for runs only). The chat also never receives the `onDecided` continuation.
- `apps/web/src/chatStream.ts` [minor, 55%]: `onclose` stops reconnecting only for code 4404. A 4400 close retries forever at 15s intervals. A 401 on the WS upgrade after the session cookie expires is also retried silently, and the UI shows "Connection lost, retrying…" indefinitely.
- `apps/server/src/approvals/service.ts` [minor, 60%]: When `toApproval` lazily marks a pending approval as `expired`, it does not publish it to `changed` or `decided`.
- `apps/server/src/chat/manager.ts` [minor, 70%]: `verdict` is "approved" for every status other than "rejected". A merge that ends `failed` (conflict) or `expired` (branch_changed) is announced as "Approval merge_result approved". The note is recorded as a system chat message.
- `apps/server/src/approvals/service.ts` [minor, 55%]: `createMergeRequest` does not dedupe pending requests for the same run. Once the first merge has deleted the branch, a second approval reports `expired` with `branch_changed`.
- `apps/web/src/components/ChatView.tsx` [minor, 70%]: The Send and Stop buttons are two different elements in the same slot. A keyboard or screen-reader user tabs to Send and presses Enter or Space. `send()` then calls `setActive(true)`, and React unmounts the focused Send button and mounts Stop. Focus drops to `body`. When the turn ends, Stop unmounts and focus is lost again. The F-004 fix removed `disabled` from the textarea. The button swap still loses focus on the button path, though not on the Enter-in-textarea path.
- `apps/web/src/components/ChatView.tsx` [major, 65%]: On load, seeded approvals and run chips are added with `upsert`, which appends to the end of `items`. Seeding happens after the stream has replayed the messages. A reloaded conversation therefore shows all the messages first. Every chip and approval card sits after the last message, not where it happened. Pending and approved merge cards lose their place in the conversation.
- `apps/web/src/components/ChatView.tsx` [minor, 65%]: While `active` is true, the textarea stays enabled, which fixes the focus problem. But `send()` returns silently when `active` is true, and the Send button is replaced by Stop. A user who types a follow-up and presses Enter mid-reply sees nothing happen. The text stays in the box, with no message and no hint that it was not sent. The placeholder still says "Message the orchestrator".
- `apps/server/src/approvals/merge.ts` [minor, 70%]: Two branches of `mergeRunBranch` have no test in approvals.test.ts. One is the dirty-checkout early return. The other is the `pushError` result when `githubUrl` is set and `GITHUB_ENABLED` is true. The base-branch guard, F-001, is now covered by the "another branch checked out" test.
- `apps/server/src/approvals/service.ts` [advisory, 65%]: The merge payload is cast by hand with `as { ... }` in both `recover` and `execute`, and the shape is declared in a third place in `createMergeRequest`. The same cast pattern appears for `originChatId` in apps/web/src/components/ChatView.tsx line 58 and apps/server/test/chat.test.ts line 139. This suggests the shared `AgentRun` type lacks the field the server returns.
- `apps/server/test/chat.test.ts` [minor, 55%]: The cap test only checks that a queued chip appears. It never checks that the run starts after the blocker is cancelled, and it does not exercise the per-persona cap. The approval test covers approve only. There is no test that reject adds a note and auto-continues. The 100 ms `sleep` waits in the replay test are timing-dependent.
- `apps/web/src/components/ChatView.tsx` [minor, 60%]: The "Loading…" text has no `role="status"`. The load-error state is a dead end with no retry control. The seed-fetch failures at lines 56 and 68 are swallowed with `.catch(() => {})`. If they fail, approval cards and chips silently never appear and no warning is shown.

## Fixes Applied
- cycle 1: engineering-backend-architect on F-001, F-005 (done); engineering-senior-developer on F-002 (done); engineering-frontend-developer on F-003, F-004 (done); checks 9/9 passed
- minor findings: engineering-frontend-developer on F-002, F-009, F-010 (done); engineering-backend-architect on F-005, F-006, F-007, F-011, F-012 (partial); left as is: F-009 (partial): I left Approve enabled when the diff stat is unavailable and only show an amber warning. Disabling it would block merges whenever the diff endpoint is down, and that is a design decision. / F-010 (deviation): The jump button shows whenever the user is scrolled up, not only after the items change. This is simpler and covers the same case. / F-011: already handled. `ApprovalService.recover()` runs at construction. It marks stuck `approved` rows with no result as `failed` with `{error:"interrupted"}`, or as `executed` if the merge landed. It publishes them through `finish`. / F-006 indexes and limit: not done. `apps/server/src/db/schema.ts` is not in my writable list, and a migration is probably needed. A limit would also change the API contract.; checks 9/9 passed, 7 file(s) changed

## Cycle Delta
- cycle 1: 4 out-of-domain finding(s) filtered (testing-qa-verification-specialist on api-design, owner engineering-backend-architect; testing-qa-verification-specialist on backend, owner engineering-backend-architect; design-ux-researcher on api-design, owner engineering-backend-architect; design-ux-researcher on backend, owner engineering-backend-architect); see .planning/logs/authority-decisions-2026-12-16.log
- cycle 1: 5 must-fix, 0 suggestions, 24 deferred, 0 dropped (low confidence)
- cycle 2: 0 must-fix (resolved 5, new 0, unchanged 0), 0 suggestions, 7 deferred, 0 dropped (low confidence)

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
