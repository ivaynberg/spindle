# Return-to-thread recap UX review

Independent UX reviewer · 2026-12-26 · Base `2750d48` · Candidate tree `4e70866d` · Final tree `ef8c755f` · **Passed**

## Scope and evidence

I compared the confirmed return walkthrough to the built web app, conversation view and settings workspaces in Chrome at 1440 × 900. I launched the fixture server with an isolated home on port 15811 and used Playwright with a controlled browser clock. I sent a sample request, typed a draft and simulated returning after 9:59 and 10:00. Only the latter opened a recap. Its named status exposed the request, result and absence of a stated next step. The composer retained the draft. Keyboard dismissal restored composer focus and prevented another reminder for that turn. See `ux-recap-light.png` and `ux-recap-dark.png`.

After sending a second message, the card flagged new activity and Refresh showed the new goal. I blocked the history request, reloaded, opened the manual recap and unblocked history. Retry restored the correct result. See `ux-recap-retry.png`.

## Integration checks

- **Settings** — General suits a browser preference. I verified invalid zero disabled saving, Off survived reload and switching through New thread with a two-minute delay preserved the draft and triggered at 2:00 but not 1:59.
- **Command palette (⌘K)** — I searched by keyboard and pressed Enter to reopen a dismissed recap and request one with reminders off. Recap on return focused the correct General field. The delay initially fell below the visible scroll area in `ux-recap-general.png`.

## Findings

UX-1, minor. Refresh removes its own button and focus returned to the document body in Chrome. Keyboard users lose their position. The web owner should move focus to a stable recap control on Refresh and Retry. Centering the settings jump would also expose the delay immediately.

## Recheck and residual risks

UX-1 resolved by the web owner. On the rebuilt tree I repeated the default boundary, dismissal, keyboard commands, draft, new reply, disabled reminders and blocked history exercises. Browser focus assertions passed on the stable recap after both Refresh and Retry. The Settings jump now shows both fields together in `ux-recheck-general.png`. I also verified disappearance of stale content and recovery when disconnecting and restoring the fixture socket on the original candidate.

I examined the accessibility tree, without a live screen reader or user study. The fixture did not use a live provider or exercise concurrent delivery approvals.
