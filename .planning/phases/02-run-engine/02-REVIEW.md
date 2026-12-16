# Phase 2: Run Engine — Review Summary

## Result: PASSED

**Cycles Used**: 3
**Reviewers**: testing-qa-verification-specialist, engineering-senior-developer, engineering-backend-architect, design-ui-designer
**Evaluators**: code-quality, ui-ux, integration, business-logic
**Completed**: 2026-12-16

## Findings Summary
- Must-fix (blocker, critical, major) found: 5; fixed: 5; unresolved: 0
- Suggestions (minor, advisory): 0
- Deferred (confidence 50-79%): 22
- Hot spots (flagged by 2+ reviewers): `apps/server/src/runs/manager.ts`, `apps/server/src/adapters/claude.ts`, `apps/server/src/runs/routes.ts`, `apps/web/src/components/LogStream.tsx`, `apps/web/src/pages/RunView.tsx`, `apps/web/src/components/StartRunForm.tsx`, `apps/web/src/components/RunStatusBadge.tsx`, `apps/server/test/runs.test.ts`

## Findings Detail
| ID | Severity | Location | Issue | Reviewers | Confidence | Status |
|----|----------|----------|-------|-----------|------------|--------|
| F-001 | critical | `apps/server/src/runs/manager.ts:134-137` | `execute()` is started as `this.execute(...).finally(...)` with no `.catch`. `mkdirSync` and `createWriteStream` run outside the `try`. The `readline` "line" handlers also call `emit()`, which does a synchronous DB insert, and `jsonl.write`. The `WriteStream` has no `'error'` listener until `finished()` attaches one at the end. So if `DATA_DIR/runs` is unwritable, the disk is full, or an insert throws mid-run, the rejection is unhandled. A stream error with no listener is also an uncaught exception. Either one crashes the Node process. If the throw happens before spawn, the run row stays `queued` forever. After the restart, `reconcile()` marks it `interrupted`. If it happens after spawn, the claude process group is orphaned and keeps running with no owner. | testing-qa-verification-specialist, engineering-backend-architect | 80% | fixed |
| F-002 | major | `apps/web/src/components/LogStream.tsx:7` | The `dim` class uses `text-slate-500` at `text-xs` for the "system: model" and "status: …" rows. RunView.tsx line 95 does the same for the session id. Slate-500 (#64748b) on the dark slate-900/950 backgrounds gives roughly 3.6–3.9:1. | design-ui-designer, evaluator:ui-ux | 80% | fixed |
| F-003 | major | `apps/web/src/components/LogStream.tsx:70-75` | The live log container has no `role="log"` or `aria-live`. The status badge in RunView.tsx lines 77 and 80-88 also changes silently. Events are appended to the DOM as they stream in, but nothing is announced. | design-ui-designer, evaluator:ui-ux | 80% | fixed |
| F-004 | major | `apps/web/src/pages/RunView.tsx:37` | The F-004 fix is incomplete. `openRunStream` in `ws.ts` (lines 42-46) still reconnects silently while a run is live. It calls `onClose` only after a terminal status or a 4404 close. Suppose the server restarts mid-run, or the network drops for 30 seconds. The socket closes with a code other than 4404 and the run is not terminal. `streamEnded` stays false, so the "Live updates stopped" banner never shows. The badge keeps reading "running" and the log freezes with no sign of a problem, which is the original complaint. When the banner does show (4404 while still active), it says "Reload the page to retry". That is the wrong advice if the stream was retrying by itself. | design-ui-designer, evaluator:ui-ux | 80% | fixed |
| F-005 | major | `apps/web/src/ws.ts (used by apps/web/src/pages/RunView.tsx):42-47` | F-004 is not fixed. `onClose` now sets `streamEnded`, but `openRunStream` only calls `onClose` through `finish()`. That happens only when a terminal status has been seen or the close code is 4404. When the socket drops during a run (server down, network loss, proxy timeout), `ws.onclose` just schedules a reconnect with backoff, and `onClose` is never called. The banner needs `streamEnded && active`. A terminal run is not active, and a 4404 run does not render at all. So the banner cannot show in practice. The user sees the "running" pulse and a frozen log with no sign of trouble. The banner text, "Reload the page to retry", also describes a state that never occurs. | testing-qa-verification-specialist | 85% | fixed |

## Reviewer Verdicts
- Cycle 1, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 1, engineering-senior-developer: **PASS**
- Cycle 1, engineering-backend-architect: **NEEDS WORK**
- Cycle 1, design-ui-designer: **NEEDS WORK**
- Cycle 1, evaluator:code-quality: **NEEDS WORK**
- Cycle 1, evaluator:ui-ux: **NEEDS WORK**
- Cycle 1, evaluator:integration: **NEEDS WORK**
- Cycle 1, evaluator:business-logic: **NEEDS WORK**
- Cycle 2, testing-qa-verification-specialist: **NEEDS WORK**
- Cycle 2, engineering-senior-developer: **PASS**
- Cycle 2, engineering-backend-architect: **NEEDS WORK**
- Cycle 2, design-ui-designer: **NEEDS WORK**
- Cycle 3, testing-qa-verification-specialist: **PASS**
- Cycle 3, engineering-senior-developer: **PASS**
- Cycle 3, engineering-backend-architect: **PASS**
- Cycle 3, design-ui-designer: **PASS**

## Suggestions (Not Required)
(none)

## Deferred (Medium Confidence)
- `apps/server/src/adapters/claude.ts` [major, 70%]: The user's task is passed right after `-p` with no `--` separator. `--model` also takes a free-text value with no validation (`StartRunInput` only checks min and max length). A task that starts with `-`, such as `--dangerously-skip-permissions ...` or `- fix the bug`, can be read by the claude CLI as an option instead of the prompt. The `--permission-mode` flag comes later in the args. Whether it overrides an earlier injected flag depends on the CLI's parser.
- `apps/server/src/runs/manager.ts` [major, 65%]: The readline `line` callbacks call `adapter.parseLine`, `this.emit` (a synchronous DB insert) and `jsonl.write` with no try/catch. `parseLine` in claude.ts (lines 55 and 62) reads `b.type` on content items without checking them. A `null` item or a non-iterable `content` throws. A DB error in `emit` throws too.
- `packages/shared/src/adapter.ts, /home/user/triad-app/apps/server/src/runs/manager.ts` [minor, 75%]: `buildCommand` takes `options: Record<string,string>`. The only caller, `manager.ts` line 212, always passes `options: {}`, and nothing in `StartRunInput` or the routes can set it. The `options.permissionMode ?? config.CLAUDE_PERMISSION_MODE` fallback in `claude.ts` line 31 can never take its left side. `id` is also typed `"claude" | "codex"`, but only claude exists and `start()` hardcodes `getAdapter("claude")`.
- `apps/server/src/adapters/claude.ts` [minor, 55%]: The `system` event payload and the `result` event payload each embed the full original message as `raw: msg`. `system.tools` is also copied out separately. The same data is stored twice in `run_events.payload` and sent twice over the WebSocket. The unmodified stdout line is already written verbatim to `<id>.jsonl`.
- `apps/server/src/runs/routes.ts` [minor, 70%]: `GET /api/projects/:id/runs` returns `[]` with 200 for an unknown project id, while `POST` on the same path returns 404. `GET /api/runs` has no `limit` parameter and a fixed default of 50, and `list` has no cursor. The project run list is hardcoded to 50 and cannot be paged.
- `apps/server/src/db/schema.ts` [minor, 55%]: The only index on `agent_runs` is `(project_id, created_at)`. `reconcile` and `GET /api/runs?status=` filter on `status` alone, so they scan the whole table.
- `apps/web/src/pages/RunView.tsx` [major, 75%]: Cancel is a destructive action that kills the process group. It has no confirmation, and the label stays "Cancel" while the request is pending. The only feedback is the disabled state. A failed cancel adds "Could not cancel" to the header, but nothing clears it afterwards.
- `apps/web/src/components/StartRunForm.tsx` [minor, 60%]: The model field is free text with no placeholder or hint, and nothing explains the default "sonnet". The Start button doesn't change while `busy`. The error `<p>` is not tied to the inputs. A 400 gives only "Check the task and model", with no hint about which field is wrong.
- `apps/web/src/components/RunStatusBadge.tsx` [minor, 75%]: The running badge uses `animate-pulse` with no `motion-reduce` override. The pulse also dips the badge's opacity, so its contrast keeps changing.
- `apps/server/src/adapters/claude.ts` [minor, 70%]: `msg: any` and `(c as any).text` are used, so the whole stream-json shape is untyped. The `msg.message?.content ?? []` loop is unchecked. If `content` is a string, it iterates characters.
- `apps/server/test/runs.test.ts` [major, 70%]: The restart criterion is only partly tested. The reconcile test inserts a single `running` row and never a `queued` row. It never checks that past events and JSONL are still readable after the restart. `RunManager.shutdown()` (marks live runs `interrupted` on close) has no test. No test measures the "within about 1s" live-delivery latency.
- `apps/server/src/runs/manager.ts` [minor, 50%]: `stop()` returns silently when `live.child.pid` is undefined, which happens after a spawn error. `cancel` then returns the non-terminal run. A cancel arriving between the spawn `error` event and `close` is dropped.
- `apps/server/src/runs/stream.ts` [minor, 50%]: There is no `socket.on("error")` handler, and `send` and the replay loop are not guarded. If `runs.events` throws (for example a `JSON.parse` failure on a stored payload), or `socket.send` throws after a half-open close, the exception escapes the handler.
- `docker-compose.yml` [minor, 75%]: `CODEX_BIN` is defined in config.ts, compose and .env.example, but no code reads it. `getAdapter("codex")` throws. The compose file also hard-requires `${HOST_HOME}/.codex` as a bind mount with `create_host_path: false`.
- `apps/server/src/runs/manager.ts` [advisory, 50%]: `type: r.type as RunEventType` is an unchecked cast of a free `text` column. The schema declares `type` as plain text, while the `status` columns use enums.
- `apps/web/src/components/StartRunForm.tsx` [minor, 65%]: The Start button has no busy label. On a 409 the error says a run is already active but gives no link to it. Nothing checks for an active run, or an archived project, before enabling the form. The model input is free text with no hint or suggestions (for example a `datalist`), and no `autoCapitalize="off"` or `spellCheck={false}`.
- `apps/server/src/runs/manager.ts` [major, 75%]: The `jsonl` WriteStream gets an `error` listener only inside `finished()`, which runs after the child exits. If a write fails during the run (ENOSPC, EACCES, or a missing directory), the stream emits `error` with no listener. This is an uncaught exception and crashes the server process.
- `apps/server/src/runs/manager.ts` [minor, 60%]: `killGroup` rethrows any error other than ESRCH, such as EPERM. In the `setTimeout` SIGKILL callback this becomes an uncaught exception.
- `apps/web/src/ws.ts` [minor, 55%]: The server sends the run's `status` message first, before replaying events. The client sets `terminal = true` as soon as it sees a terminal status. If the socket drops during the replay of a long finished log, `onclose` sees `terminal` and calls `finish()` without reconnecting. The remaining events are never loaded.
- `apps/server/src/runs/manager.ts` [minor, 55%]: `reconcile()` sets `interrupted` directly in SQL. It writes no terminal `status` event to `run_events`, whereas every other terminal transition does. Runs interrupted by a crash or restart end their stored log with no closing status line, and `LogStream` shows no final status for them.
- `apps/server/src/runs/manager.ts` [advisory, 60%]: The `.finally(() => {` body is indented at the same level as the chain, not one level deeper. This is a formatting slip left from the F-001 edit. There is no behavior bug.
- `apps/web/src/components/LogStream.tsx` [minor, 60%]: The `role="log"` and `aria-live` element only mounts once `events.length > 0`. Screen readers often do not announce the first content of a live region that is inserted into the DOM already filled. The "Waiting for output…" state sits outside any live region. The first event (typically the system row) is therefore likely to go unannounced.

## Fixes Applied
- cycle 1: engineering-backend-architect on F-001 (done); engineering-frontend-developer on F-002, F-003, F-004 (partial); checks 15/15 passed
- cycle 2: engineering-frontend-developer on F-005, F-004 (done); checks 15/15 passed
- minor findings: engineering-backend-architect on F-002, F-003, F-005, F-006, F-007 (done); engineering-frontend-developer on F-011, F-012, F-013 (done); left as is: F-003 (try/catch around the line callbacks): the callbacks in manager.ts were already wrapped in `guard()`, which logs errors and continues. I only added the adapter guard. I did not add an extra `raw` event on error. / F-002 (model regex in `StartRunInput`): `StartRunInput` is in packages/shared, outside my writable files. I put the same check in `manager.start()` instead. Move it into the shared schema later if you want it there. / F-007 (retention policy for `run_events` and the JSONL files): not done, because it needs a design decision.; checks 15/15 passed, 12 file(s) changed

## Cycle Delta
- cycle 1: 1 out-of-domain finding(s) filtered (engineering-senior-developer on api-design, owner engineering-backend-architect); see .planning/logs/authority-decisions-2026-12-16.log
- cycle 1: 4 must-fix, 0 suggestions, 20 deferred, 0 dropped (low confidence)
- cycle 2: 1 out-of-domain finding(s) filtered (design-ui-designer on backend, owner engineering-backend-architect); see .planning/logs/authority-decisions-2026-12-16.log
- cycle 2: 2 must-fix (resolved 3, new 1, unchanged 1), 0 suggestions, 2 deferred, 0 dropped (low confidence)
- cycle 3: 1 out-of-domain finding(s) filtered (engineering-senior-developer on backend, owner engineering-backend-architect); see .planning/logs/authority-decisions-2026-12-16.log
- cycle 3: 0 must-fix (resolved 2, new 0, unchanged 0), 0 suggestions, 0 deferred, 0 dropped (low confidence)

## Coverage
No coverage data found (looked for coverage/coverage-summary.json, coverage-summary.json, coverage/lcov.info, lcov.info, coverage.xml, coverage/cobertura-coverage.xml, coverage/coverage.xml, coverage.txt, coverage/coverage.txt). Advisory only: run the test suite with coverage to check review.coverage_thresholds.
