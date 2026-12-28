# Sibling threads in the inspector

- Independent software architecture reviewer, 2026-12-28
- Base `df86c04`, candidate and final reviewed diff `29aea6cdaf326ff080c3edc3a9ccda3b74011544` (git diff of apps/web, docs/architecture.md, docs/development.md, docs/settings.md and e2e piped to git hash-object --stdin)
- Local production web build, simulated agent, Chrome. Only apps/web changed at runtime.
- Verdict — Passed

## Scope and evidence

Compared the confirmed sibling-inspector walkthrough with the working diff. A single AssignmentPolicy now follows the task name in both inspector layouts. Screen keys Inspector by thread and hides the selector for settled conversations and drafts. AssignmentPolicy reuses useBoard and its existing thread-keyed query. No workspace, public export, schema or browser/server dependency changed. Ran yarn boundaries successfully.

The authenticated browser client submits a decision through packages/api-contracts/index.ts. The assignments schema validates the policy enum. packages/api-server/index.ts passes the existing lifecycle check to store.assignments.decide. In packages/conversation-store/assignments.ts the server resolves the thread’s task, writes tasks.sibling_policy and reads it back for each sibling’s board. The action grants no new agent operations, initiates no provider calls and changes no GitHub authority. Concurrent policy writes retain existing ordering semantics.

A failed decide request leaves the controlled value on board data. The mutation invalidates the query on settlement and shows the error, allowing a fresh selection. Offline, pending and unloaded states disable writes. Reconnect invalidates the board. Reviewed passing Playwright results for the aborted request, retry, second thread, narrow inspector focus, retained draft and disconnect, plus existing palette navigation and parallel-work settings coverage. No live providers or concurrent browser stress tests were used.

## Integration checks

- **Settings** — The guidance now points to the inspector. The server default still applies on task creation in packages/conversation-store/index.ts. The inspector writes only the selected task.
- **Command palette (⌘K)** — The action requires an active unsettled conversation outside history search. It uses existing inspector expansion, scroll and focus handling, falling back to the fieldset when disabled. It never invokes decide or changes draft state.

## Findings

No architectural defects found. The control retains the existing authorization, task ownership and error handling, and the palette adds navigation only.

## Independent architecture recheck

Passed on final diff `fa5692c13cfd1bb9fe00d61b9899ed2d515140d1` against `df86c04`, 2026-12-28. The policy selector reads the existing mutation’s error state to show the approved retry guidance. Query failures retain their own message. The saved value still comes from the board and retry uses the same authorized decision path. No new writes, state ownership or dependencies were introduced. Settings still controls the new-task default and ⌘K still only navigates to the selector. Reviewed the five passing browser checks, including the exact failure message, preserved value and successful retry. No additional findings.
