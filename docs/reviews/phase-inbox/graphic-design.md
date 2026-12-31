# Decision Inbox graphic design review

Independent graphic designer · 2026-12-30 · Base `51eabd8` · Candidate `683a3bff` · Final `96f204bc` · **Passed**

## Scope and evidence

I used Chrome on macOS with the compiled web client, a temporary Spindle server and the two simulated CSV decisions from `e2e/inbox-seed.mts`. The feature touches the web app, API contracts and server, conversation store, session events, workspace CLI and bridge. I compared the actual layout with `gd-walkthrough.png` from the confirmed prototype.

At 1280 pixels, `gd-light.png` shows keyboard focus and disabled sends. At 1440 pixels, `gd-dark.png` shows the selected recommendation, enabled action and sidebar count. Aborting the answer request preserved the choice and showed a readable warning above Retry in `gd-error.png`. The 390-pixel views in `gd-phone.png` and `gd-largephone.png` show wrapped actions at normal and 125% root size. `gd-large.png` and `gd-answered.png` show the enlarged desktop layout and history after successful retry. No horizontal overflow occurred in the decision list. I did not measure live provider streaming.

## Integration checks

- **Settings** keeps the server-wide switch in Experimental. I confirmed the scope note and switched the inbox off in `gd-settings.png`. The original thread retained the custom reply and action on mobile in `gd-fallback.png`. The existing theme switch also worked.
- **Command palette (⌘K)** provides a direct alternative to sidebar navigation. Searching Open Decision Inbox showed a highlighted action with the Pending questions detail in `gd-palette.png`. Enter opened the list.

## Findings

**GD-1 · Medium · Web owner.** The global h3 styles in `apps/web/style.css` uppercase the question and use muted ink in both views. Compare `gd-light.png` with `gd-walkthrough.png`. This loses distinctions between names such as userId and userid. Restore the original text case, normal tracking and primary ink in `.decision h3` and verify in both themes and in the source thread.

**GD-2 · Low · Web owner.** The header action sits next to the heading and identical task and thread names appear twice in `gd-light.png`. Align the action to the right and collapse identical labels to reduce wrapping on narrow screens. This refinement is optional.

## Recheck

**GD-1 and GD-2 resolved on `96f204bc`.** I reran the desktop, mobile and enlarged-text cases. Compare `gd-after-light.png`, `gd-after-phone.png` and `gd-after-fallback.png` with their original captures. The questions preserve mixed case and use the primary text color. Identical labels appear once. The history control aligns at the right on desktop. The retry retained the selected answer and Chrome reported focus on the confirmation status in `gd-after-saved.png`. No outstanding graphic design findings.
