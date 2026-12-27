# Scroll to bottom UX review

Independent UX reviewer, 2026-12-26. **Passed** on base `e8d634d`, candidate and final diff `cff8b61f` for apps/web, packages/conversation-view, docs/architecture.md and e2e.

## Scope and evidence

I exercised the production web build in headless Chromium at 1280 × 720 using an isolated home seeded with the eight simulated turns from `e2e/timeline-seed.mts`. The button matched the approved walkthrough. Scrolling up revealed the labeled action. During entry its sampled opacity was 0.62. Clicking disabled it during the fade, then it became hidden at a 7 px downward offset. Keyboard activation returned focus to the conversation. See `ux-light.png` for the visible focus ring.

I searched history for “smallest fix”, opened the result at offset zero, and clicked the button to reach 706 px. Both pane offsets and page scroll remained zero. The supplied passing timeline and history runs also covered missing prompt recovery, offline search retry and mobile access.

## Integration checks

- **Settings** needs no additional toggle. Emulating system reduced motion in dark mode produced the fully visible button with no transform and immediate dismissal. See `ux-dark.png`.
- **Command palette (⌘K)** omitted the action at the bottom. While reading history, correcting an unmatched query to “scroll to bottom” and pressing Enter returned to 657 px and preserved the unsent draft.

## Findings and residual risks

No blocking or corrective findings. As in the approved walkthrough, the floating button can temporarily cover a line near the lower edge. Scrolling moves the text clear without moving the composer. This was an expert assessment with simulated data. Physical touch and spoken screen reader output were not exercised.
