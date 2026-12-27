# Shared title UX review

- Independent UX reviewer, 2026-12-27
- Base `71d7d85`, candidate `f5ad4fc8`, final `d8b7b11f` including the [confirmed walkthrough](../../thread-delivery.html)
- Local production web build, Chrome at 1440 × 900 on macOS. Changes cover automatic-titles, api-server, conversation-store and test fixtures.
- Verdict — Passed

## Scope and evidence

I launched the disposable delivery demo with `node --import tsx tools/demo-5a.mjs 15981 --delivery`. I settled the conversation through the confirmation dialog and checked that “Export filtered orders as CSV” stayed in the heading and Delivery link. The overview kept the PRs visible. See `ux-thread.png`, `ux-light.png` and `ux-dark.png`. Starting and cancelling a sibling draft preselected the same name and left the Delivery row intact.

I compared the walkthrough with the test results for edits during naming, sibling creation, malformed output, simultaneous collisions and restart in `e2e/conversation.spec.ts`. All passed. These use disposable provider doubles. The demo uses a seeded result, local repositories and simulated GitHub responses. No live providers, assistive technology or user interviews were involved.

## Integration checks

**Settings** — The existing blank task field already opts into automatic naming. A custom name overrides it. The grouping control stays hidden with one thread as intended by the existing sidebar, although the prototype displays the switch. The multi-thread delivery test passed in both grouping modes. I checked the preference specification and saw no new preference or override.

**Command palette (⌘K)** — I searched the shared name and used Arrow Down and Enter to open the settled transcript, then the first result to return to the overview. Both restored heading focus. The status line repeats the title before “Settled” where the prototype uses “Thread”. This is redundant, but the distinct status, task label and destinations remained usable. A separate delivery action appeared for the two linked PRs. See `ux-palette.png`. The approved scope keeps palette behavior unchanged.

## Findings

**UX-1 · Low · Demo recovery** — In the single-thread demo I simulated an offline refresh and saw focus stay on Retry. Removing the offline marker and retrying still failed. The demo selected the repository-only GitHub stub for `--delivery` alone. The implementation owner should enable the existing PR stub in that mode and verify that Retry restores Refresh. This affects reproducibility of the walkthrough, with no production code involved.

## Recheck and residual risks

The owner enabled the PR stub for single-thread delivery and shared the refresh regression check across both delivery scenarios. On `d8b7b11f` an initial immediate refresh did not show Retry in my run. After reloading the overview and waiting for both PR details, I confirmed the saved-history alert, focus on Retry, successful refresh after restoring connectivity, keyboard navigation in both directions and draft cancellation. See `ux-offline.png`. UX-1 is resolved. For consistent simulation, allow the overview to finish loading before triggering a failure. Passed.
