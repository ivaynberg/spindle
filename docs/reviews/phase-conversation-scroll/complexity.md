# Conversation scrolling complexity review

- Reviewer — Codex, code complexity specialist, 2026-12-26
- Base `e8d634d`, candidate and final diff `28a36ca4eb9747f87ead63e76baa0586debf0a93` from `git diff e8d634d -- apps/web/timeline.css docs/architecture.md e2e/timeline.spec.ts | git hash-object --stdin`
- Build — local Spindle web build, Playwright Chrome, simulated timeline fixture
- Verdict — Passed

## Scope and evidence

Compared the approved conversation-scroll walkthrough with the web stylesheet and the conversation view. The existing article already owns vertical overflow. Making it the containing block keeps its positioned status announcements inside that region. Vertical overscroll containment protects the boundary. The selector is narrower than the simulation and leaves unrelated articles alone.

The original test log showed 459 pixels of extra page height. I reran `yarn playwright test e2e/timeline.spec.ts` against the built candidate. It passed desktop and phone overflow checks, earlier keyboard navigation, a missing prompt and retry, and draft preservation. The supplied history search run also passed.

## Integration checks

- **Settings** — The existing dialog preserved the measured reading position on dismissal. Scroll containment needs no preference, default, or persistence path.
- **Command palette (⌘K)** — The existing visibility check in `apps/web/palette.tsx` routes Jump to prompt through the picker. The timeline focuses the target with browser scrolling suppressed and adjusts the article directly. The test exercised search, selection and focus. No duplicate shortcut or availability rule was added.

## Findings

No findings. One scoped rule adds two declarations and no runtime branches, state, event listeners, dependencies or public APIs. The regression checks reuse the existing fixture and a local page measurement, with no additional server setup.

## Recheck and residual risks

No recheck required. Evidence covers Chrome with simulated data. Native touch inertia and other browser engines were outside this review.
