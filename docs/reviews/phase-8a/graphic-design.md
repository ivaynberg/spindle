# 8a graphic design review

Independent graphic design reviewer · 2026-12-26 · base `87063fc` · candidate `a9a61b82` · final `43dd914c` · Passed

## Scope and evidence

I exercised the production web build in Chrome with a temporary SQLite store seeded by `e2e/pins-seed.mts` on port 29322. The web app, API contracts, API server and conversation store ran locally. The payment threads used fixture messages. Only the failed save was simulated by aborting the edit request.

- Compared the approved `docs/pins.html` hierarchy with thread and task grouping, two shortcuts above Waiting, and a third shortcut after snoozing. Filled pins, text labels, arrows and the selected row were distinct in light and dark themes. See `g-light.png` (1280), `g-dark.png` (1440), `g-wide.png` (1920) and `g-dense.png` (1280).
- Verified reorder after Retry, page reload, task overview and conversation navigation, pin and unpin via Commands, and the earlier Thread actions → Snooze workflow. Waiting stayed at two until snooze split the two groups. Checked the wrapped controls at 870, horizontal rail at 390 and simulated 18px navigation text at 1280 in `g-tablet.png`, `g-selected.png` and `g-large.png`. Labels truncate while controls remain available.
- Reviewed `packages/conversation-store/pins.test.ts` for server restart, archive, restore, deletion and duplicate prevention. These checks were outside my live visual run. I did not exercise streaming or physical touch hardware.

## Integration checks

**Settings** remains unchanged. Direct ordering across the two views makes another preference unnecessary. Theme switching and the saved grouping stayed independent of order.

**Command palette (⌘K)** showed a single contextual action with the matching title for the selected task and thread. The pin icon, highlighted result, keyboard hint and clear action text follow the existing palette. See `g-Unpin task.png` and `g-Pin thread.png`.

## Findings

**G8a-1 · Medium · Implementation owner · 8a**. On a 390 × 850 viewport, pin the payment thread, switch to task grouping, pin Checkout reliability and abort the request to move the task up. In `g-mobilefail.png`, the alert appeared outside the visible horizontal rail. The old order remained, with no visible explanation or retry. At 1280, Retry and Dismiss sit close together in `g-failure.png`. Bring the alert into view when a save fails, separate the actions and verify that Retry is visible before interacting with it.

**Recheck · Resolved on `43dd914c`**. Repeated the failed move with the same seed and Chrome build configuration. At 390 × 850, the sidebar brought the message into view. Both Retry and Dismiss passed full viewport intersection checks before interaction, with separate tinted hit areas clear of Settings (`g-fixed.png`). At 1280, Dismiss wraps intact below the message (`g-fixedwide.png`). Retry applied the move and the task appeared first. No graphic design findings remain open.
