# 8a pinning complexity review

- Independent Codex complexity reviewer, 2026-12-26
- Base `87063fc`, candidate `a9a61b82`, final revision `43dd914c`
- Local production web build, headless Chrome, simulated conversations and temporary SQLite databases. Packages reviewed include web, api-contracts, api-server and conversation-store.
- Verdict **Passed**

## Scope and evidence

Compared [the approved walkthrough](../../pins.html) with both grouping modes. The browser test passed on port 29324 with a separate output directory. It pinned a thread and task, aborted a reorder, retried, reloaded, opened both existing routes, toggled both targets through Commands and snoozed a thread. Attention counts stayed at two through edits and split only after snooze and regrouping.

All three tests in `packages/conversation-store/{pins,archive}.test.ts` passed. They cover duplicate requests, stale moves, persisted order after database restart, unchanged thread state, archive, reopen, deletion and the earlier archive naming workflow.

## Integration checks

- **Settings** — The existing grouping preference selects the view. One ordered list in the trusted user's database serves both views. There is no duplicate default, preference or reset path.
- **Command palette (⌘K)** — The overview and transcript supply the selected task and thread respectively. The palette reuses the sidebar action factory, availability guard, mutation and configured shortcut. The browser test exercised both Pin and Unpin in each context.

## Findings

No change required. Attention grew from 239 to 249 lines and the palette from 463 to 470. The separate 187-line web module owns the controls, state and recovery. No workspace dependency was added. The two API procedures keep storage details out of the browser.

The longest path starts with an adjacent target in the visible list. The store verifies the neighbor and swaps positions within one transaction, preserving hidden slots. Stale moves refresh the order and require a new choice. Transport failures allow retry of the original edit. This avoids maintaining an optimistic copy or renumbering every row.

## Recheck and residual risks

The mutation returns a list while the client independently invalidates the query on settlement and socket notification. This can add reads. Keeping authoritative refresh after a lost response is justified. Large-list throughput and simultaneous clients were not benchmarked. No regression or outstanding complexity blocker was found.

Final recheck passed on `43dd914c`. Both alerts share a stable mount callback that reveals the nearest edge without extra state. The Chrome scenario passed again, including full visibility of Retry and Dismiss at 390 × 850, retry and return to desktop. The spacing and scroll changes leave the action and ordering paths intact.
