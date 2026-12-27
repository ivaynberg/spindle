# Scroll to bottom · Graphic design

Independent graphic design review, 2026-12-26. **Passed** on base `e8d634d`, candidate and final diff `cff8b61f` across apps/web, packages/conversation-view, docs/architecture.md and e2e.

## Scope and evidence

I exercised the built web app in Chromium with the eight-turn timeline fixture, in both themes at 1280 × 720, 1440 × 900, 1920 × 1080 with a 19 px root font, and 375 × 760. The centered 42 px button, white label, arrow and 14 px bottom inset match the [approved simulation](../../scroll-to-bottom.html). Keyboard focus remains distinct in `design-light1280.png`, `design-dark1920.png` and `design-light375.png`. The button overlays the last visible lines while reading, as designed. It clears the composer and does not shift content or panes.

I sampled partial opacity and vertical translation during entry and exit. The button disabled during exit and finished hidden at 7 px. Compare `design-dark1280.png` and `design-darkbottom.png`. On a phone viewport I sent a simulated prompt and scrolled up during the reply. The conversation stayed at 120 px until activation returned it to 1124 px.

## Integration checks

- **Settings** — The OS motion preference is sufficient. With reduced motion emulated at 375 px, both themes switched visibility without translation or intermediate opacity.
- **Command palette** — ⌘K showed the selected action with the matching down arrow in `design-lightpalette.png` and `design-darkpalette.png`. Activation returned to the newest reply. Reopening and filtering at the bottom returned no matching action.

## Findings and residual risks

No visual changes required. No recheck needed. Native touch inertia and live providers were outside this pass. A scripted scroll in the same frame as prompt submission could run before initial follow positioning finished. Scrolling during the active reply preserved the reading position.
