# Conflict Prediction · software architecture

Independent architecture reviewer · 2026-12-30 · Base `51eabd8` · Candidate `7bfd9b74` · Final `69d79a6b` · **Passed**

## Scope and evidence

Verified the manifest digest and compared the confirmed walkthrough with the local Chrome build, disposable Git repositories and SQLite store. Traced web → api-contracts → authenticated api-server → thread-lifecycle → workspace-inspection. No browser import of a server adapter. The isolated scanner adds a declared tsx runtime dependency. Workspace boundaries passed.

Four focused Vitest checks passed, including the earlier multi-repository turn capture, independent preference persistence, disjoint lines, equal edits and insertion gaps. The Playwright scenario passed with a private commit against uncommitted changes, unchanged index bytes, an unavailable checkout, successful retry, an automatic refresh and disabling the feature. The server derives paths from the task. Git uses temporary indexes, disabled hooks, checkout-independent configuration and merge bases. No publication, provider or GitHub operation was requested.

## Integration checks

**Settings** uses the existing server flag, default Off. Disabled server requests were rejected. Comparison layout follows the saved Review preference. The server rechecks opt-in after awaiting a scan.

**Command palette (⌘K)** routes the enabled active thread to the same comparison as the inspector. Chrome confirmed keyboard entry and removal of the action on opt-out. The route cannot independently select a filesystem path.

## Findings

**A1 · Medium · Worker cleanup**. The timeout in `packages/workspace-inspection/conflicts.ts` can terminate the child during synchronous Git calls. A local Node timeout probe entered a try block, was terminated by SIGTERM and skipped finally. Consequently `shadow` in `packages/workspace-inspection/index.ts` can leave inspection directories with temporary indexes and local blobs after each timeout. The inspection owner should remove a per-scan scratch directory from the parent on exit. Verify forced termination and normal completion.

**A2 · Medium · Stale membership**. The in-flight map in `packages/api-server/index.ts` uses only task identity. If a peer settles or is added, the browser issues a new query with updated membership but can receive the prior shared response. The inspector may link to an obsolete peer or report no overlaps for an unexamined checkout. The server owner should key scans by eligible membership or reject results if the set changed. Verify a changed set while a scan is running.

## Recheck and residual risks

Verified the final manifest digest and reran workspace-inspection and thread-lifecycle. Ten tests passed across four files.

**A1 resolved.** The parent owns a per-scan scratch root, passes it to every shadow inspection and removes it after child termination. The forced timeout test confirmed an empty parent directory after failure. The test kills the worker at startup. Inspection verified the same cleanup path covers an interrupted Git operation.

**A2 resolved.** Thread lifecycle compares the eligible checkout set before and after the scan and rejects changed membership. The regression test settled a peer during a scan, observed the retry error and verified the next scan excluded the peer.

No large-repository benchmark or real provider interaction was performed. Both changes preserve the Settings and command palette decisions.
