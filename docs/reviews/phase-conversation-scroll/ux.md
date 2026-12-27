# Conversation scrolling UX review

Independent UX reviewer, 2026-12-26. **Passed** on base `e8d634d` with candidate and final diff `28a36ca4` for `apps/web/timeline.css`, `docs/architecture.md` and `e2e/timeline.spec.ts`.

## Scope and evidence

I exercised the production web build using headless Chromium and a temporary home populated by `e2e/timeline-seed.mts`. The eight simulated turns matched the approved walkthrough. At 1280 × 720, the thread opened at the latest reply. Wheeling up moved the article from 657 to 340 px. Both panes and the header stayed at y = 0 and the composer at y = 564.3. See `ux-light.png`.

## Integration checks

- **Settings** needs no preference because the reading position should always survive a dialog. Opening Settings and pressing Escape preserved 340 px and restored focus to Settings.
- **Command palette (⌘K)** already exposes Jump to prompt. An unmatched search showed “No matching prompts”. Correcting it to “smallest” and pressing Enter focused the second prompt at a scroll offset of 155 px. See `ux-dark.png`. No new command is needed.

## Findings

No defects found. Latest message returned to 657 px. Wheeling beyond the end left the page at zero and kept the draft intact. At 375 × 760 the prompt picker reached “Test double clicks” with a 760 px document and visible composer.

## Recheck and residual risks

Passed without changes. This was an expert walkthrough with simulated replies. Physical touch gestures and screen reader output were outside this check.
