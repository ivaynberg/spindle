# 8a software architecture review

- Independent architecture reviewer, 2026-12-26
- Base `87063fc`, candidate `a9a61b82`, final revision `43dd914c` (working snapshot excluding review records)
- macOS, built web client, Chrome, local API server, API contracts and SQLite conversation store
- Verdict — Passed

## Scope and evidence

Compared the [approved walkthrough](../../pins.html) with the current diff. I ran `yarn boundaries`, five Vitest checks across the store pin and archive suites and API contracts, and the built app through `e2e/pins.spec.ts` on port 29323 with temporary fixture data. All passed. Both grouping modes preserved the two waiting items. Aborting the reorder request left the saved order visible. Retry succeeded, reload retained the order, and shortcut navigation and the existing snooze workflow worked.

I also used a disposable database to hide two adjacent shortcuts by archiving their task, swap the surrounding visible threads, then reopen. Both hidden positions returned intact. Purging the task left exactly two rows in the table and no foreign key violations. Reopening the database retained the two remaining shortcuts in order. The store suite separately verified duplicate insertion, stale move rejection and unchanged thread state.

## Integration checks

- **Settings** — Direct ordering belongs to the trusted user's database under the [single-user model](../../security-model.md). Grouping stays browser-local. No preference or reset path is needed.
- **Command palette (⌘K)** — Both task overview and thread actions passed in Chrome. The palette uses the same online, availability and pending checks and mutation as the sidebar. No extra permission or confirmation is needed for a reversible shortcut edit.

## Findings

No architecture defects found. The browser consumes typed targets and edits without importing the database. No workspace dependency edges changed. The API adds two procedures behind the existing browser authorization middleware. The UUID and target kind identify a shortcut independently of its title. Migration 0030 enforces exactly one unique reference per row. The store checks visible adjacency inside an immediate transaction, so a stale move rolls back before notification. Successful edits notify authenticated clients to refresh pins alone. No branch reaches the CLI, turn runner, workspace, Git or provider adapters.

## Recheck and residual risks

Passed on `43dd914c`. I inspected the alert mount callback and mobile spacing changes. Scrolling the alert into view stays within the web client and leaves persistence and command handling intact. I reran the updated Playwright test against the existing build. At 390 × 850 both Retry and Dismiss were fully visible after an aborted reorder. Retry succeeded and desktop reload retained the new order. Both palette targets and snoozing passed again.

Stale movement was exercised by replaying an earlier request. I did not simulate simultaneous browsers or live agent traffic. A future shared database with multiple principals would need explicit per-owner keys and filtering.
