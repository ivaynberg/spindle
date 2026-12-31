# Conflict Prediction complexity review

Independent code complexity specialist · 2026-12-30 · Base `51eabd8` · Candidate `7bfd9b74` · Final `69d79a6b` · **Passed** with one advisory

## Scope and evidence

Verified the candidate file digest and compared the walkthrough with the existing Chrome build. The focused Playwright scenario passed on a disposable server and two Git checkouts. It covered the inspector, comparison layout, missing checkout, retry, mobile auto-refresh, the existing Settings save workflow and disabling the action. I reviewed web, api-contracts, api-server, thread-lifecycle and workspace-inspection.

The inspector and palette share an opener. The query hands a task ID to the server, which shares concurrent scans. Lifecycle chooses eligible worktrees. The child snapshots each pair in isolated Git directories and compares edit intervals in base coordinates. Rechecking both trees before publishing prevents a changed pair from contributing a misleading result. Retry uses the original query.

The browser module was 222 lines against 241 for Decision Inbox on the candidate. Separating the 57-line interval parser from the 90-line scan worker keeps Git setup out of edit-range tests. There is one new read procedure and no new workspace edge between Spindle packages.

## Integration checks

**Settings** — Existing persisted server switch and factory reset both default to Off. The browser gates polling, and the API independently enforces the preference. The test verified opting out hides the comparison and rejects the previous request. Review layout seeds temporary comparison state.

**Command palette (⌘K)** — Show possible conflicts takes the inspector’s opener only with an enabled, unsettled, unarchived thread. The separate preference command keeps its existing focus behavior. No duplicated shortcut or request logic. Tested the action before and after disabling it and inspected the inactive-thread guard.

## Findings

**C1 · Low · Advisory for the workspace inspection owner.** In `scan.ts`, each pair takes four snapshots including verification. Ten checkouts sharing a repository produce 45 pairs and 180 snapshots. Large tasks could exhaust the worker deadline. Measure scan time on a many-thread fixture before optimizing. If necessary, capture each checkout once per pass and revalidate before publishing, while preserving the per-pair merge base and incomplete-state handling. Verify with a shared-repository stress fixture and changed-worktree case. Deferred pending measurements.

## Recheck and residual risks

The two-thread case passed. Many-thread latency and provider behavior were outside this assessment. Verified the final digest and repeated the Chrome scenario on `69d79a6b`. It passed. The parent now owns cleanup in a single finally block, including worker timeout. A single eligibility function handles both initial selection and the post-scan membership check. The line gutters reuse the existing diff reader. The architecture guide documents the four snapshots per pair and 60-second limit. C1 remains a performance advisory. No further complexity changes required.


### Follow-up measurement by the implementation author

A disposable task with ten worktrees sharing one small repository produced all 45 expected pairwise warnings in 13.7 seconds on the development machine. No scan directories remained. Larger repositories can take longer and may reach the 60-second worker timeout.
