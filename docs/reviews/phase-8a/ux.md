# 8a UX review

Independent Codex UX reviewer, 2026-12-26. Base `87063fc`, candidate `a9a61b82`, final review `43dd914c`. **Passed** after recheck.

## Scope and evidence

Compared the approved [walkthrough](../../pins.html) with the built web app, API contracts, API server and conversation store. Used local headless Chrome at 1280 × 880 with a fresh temporary home, the two sibling threads from `e2e/pins-seed.mts` and port 29321. Replayed the pin scenario using Playwright Enter activations with controls ready. This is expert inspection with fixture conversations.

- Pinned the payment thread by thread and the checkout task by task. Two shortcuts appeared above Waiting, which stayed at two. The task and thread opened the right views. A filled pin, target-specific names, text labels and focus rings identified the actions. See `ux-light.png` and `ux-dark.png`.
- Aborted one edit request. The old order remained and an alert offered Retry. Retrying moved the task first and restored focus to its pin. Reload kept order and grouping. See `ux-error.png`.
- Snoozing from Thread actions retained the shortcut, with one waiting and one snoozed in thread mode. See `ux-snooze.png`. Separately ran the store pin test covering restart, duplicate replay, unchanged thread state, archive, reopening and deletion. No live provider was used.

## Integration checks

- **Settings** stays unchanged. Direct ordering is shared across grouping modes. The grouping switch survived reload. Escape from Settings returned focus to Settings.
- **Command palette (⌘K)** offered Unpin and then Pin for the selected task overview and the selected thread. Both pairs changed only the intended shortcut. The composer regained focus on the thread flow. The app reuses its existing shortcut binding.

## Findings

**8a-UX-1, low, resolved.** In `ux-error.png` Retry and Dismiss are separated only by a word space, making pointer targeting less forgiving. Both keyboard actions have distinct accessible names. The web owner added distinct padded buttons and scrolls the alert into view.

## Recheck and residual risks

On `43dd914c`, I repeated the keyboard flow including both palette contexts and grouping modes. At 390 × 850 a failed move scrolled both actions fully into view. Retry restored the intended order. At 1280 × 850 a second failed move showed two distinct controls. Dismiss preserved the previous order. See `ux-mobile-after.png` and `ux-desktop-after.png`.

The successful flow waits for the controls to be enabled. An immediate scripted Enter during a pending request was ignored as expected. Inspected the status and alert markup without testing a physical screen reader or conducting a user study. Restart and archive coverage came from SQLite tests.
