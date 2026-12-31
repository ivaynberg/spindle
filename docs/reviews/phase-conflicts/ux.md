# Conflict Prediction UX review

Independent UX reviewer · 2026-12-30 · Base `51eabd8` · Candidate `7bfd9b74` · Final snapshot `69d79a6b` · **Passed**

I exercised the built web app in Chrome on macOS with a disposable server and two real Git checkouts from the conflicts fixture. Changes cover web, API contracts, API server, thread lifecycle and workspace inspection. I compared the flow with the approved interactive walkthrough.

## Scope and evidence

- At 1280 × 720 I opened Add theme selector, focused the inspector warning and pressed Enter. The Conflicts heading received focus. The path, line number, two thread names, shared commit and distinct edits identified the overlap. Switching to side by side kept the index byte-for-byte unchanged. See `ux-inspector.png`, `ux-light.png` and `ux-split.png`.
- I moved one checkout during a refresh. The incomplete scan identified the affected repository, removed stale patches, offered Retry and recovered after restoration. Closing restored focus to the inspector trigger. See `ux-error.png`.
- The existing theme control switched to dark mode. I used the command palette to reopen the comparison with Enter. At 390 × 780 the panels stacked. I moved the second edit to a different line and advanced the browser clock by 31 seconds. The automatic scan reported no overlap and explained its limits. See `ux-dark.png`, `ux-phone.png` and `ux-empty.png`.

## Integration checks

**Settings**. Off by default is appropriate for background inspection. The fixture enables the flag. Saving Off closed the comparison and removed the trigger. Replaying the prior scan request was rejected. The initial layout followed the Review preference.

**Command palette (⌘K)**. Show possible conflicts reached the same comparison and focused the heading. The action disappeared after disabling the feature. I checked the active-thread condition in code.

## Findings

- **UX-1, low**. The narrow navigation rule in history-search.css sets the header font size to zero. At 390px the focused heading became a sliver beside the icon. The remaining task, path and warning stayed readable. The web owner should restore the heading font size for this view and check focus on mobile.
- **UX-2, low**. Both View thread controls have the same accessible name. Include the thread title in each accessible label so keyboard and screen-reader users can identify the destination in a list of buttons.
- The comparison identifies the shared line in the warning and file tree. It omits the walkthrough’s per-line numbers. For the sample edits the location remained clear.

## Recheck and residual risks

UX-1 and UX-2 resolved on `69d79a6b`. The web changes restored the mobile heading and added both destination titles to the accessible names. I replayed the built app in Chrome and checked the two buttons independently. The focused heading measured 61 × 25 CSS pixels at 390px. Both patches now show line numbers, with the addition on line 2. See `ux-recheck.png`. Recovery, automatic refresh and opt-out passed again.

Functional checks passed on the candidate. These observations come from keyboard and browser testing. I did not use a screen reader or interview users. Live providers and a sustained network outage were outside this fixture.
