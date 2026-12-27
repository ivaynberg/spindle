# Shared automatic title · Graphic design

Independent graphic design reviewer · 2026-12-27 · Base `71d7d85` · Candidate `f5ad4fc8` · Final reviewed diff `d8b7b11f` · **Passed**

### Scope and evidence

I exercised the built web app in Playwright Chrome on macOS with a disposable `tools/demo-5a.mjs 15983 --delivery` instance. The fixture supplies a title to the conversation store and simulates repository and PR activity. I compared the result with the confirmed [walkthrough](../../thread-delivery.html) and the automatic-titles, api-server and conversation-store changes. No web styles or components changed.

- At 1280 × 800, I settled the only thread and opened the overview. The header retained “Export filtered orders as CSV” and its EC badge. The selected row moved from Waiting to Delivery, with a textual status and PR counts clear of the pin. Compare `visual-thread.png` and `visual-light.png`.
- At 1920 × 1080, the dark overview kept the thread, PR state and recent activity distinct. The saved-status warning remained legible in `visual-dark.png`.
- At 1440 × 900 with root text set to 125%, I returned to the settled transcript and manually renamed the task with a long title ending in (2). The suffix stayed visible beside the ellipsis, the inspector wrapped the full name, and the original thread kept its title. See `visual-return.png` and `visual-long.png`. No page overflow occurred.

### Integration checks

**Settings** — General retained theme selection and grouping controls in both themes. Automatic naming adds no visual choice. See `visual-settings-light.png` and `visual-settings-dark.png`.

**Command palette (⌘K)** — I searched the identical title and moved selection with Arrow Down in both themes. The overview says “Task · Waiting for delivery”. The thread repeats the task title in its detail and shows “Settled”, unlike the walkthrough’s abbreviated thread label. The existing status text, inset focus bar, and Enter indicator remain visible. The two-PR fixture also offers Open delivery. See `visual-palette-light.png` and `visual-palette-dark.png`.

### Findings

No blocking or required visual changes. The Delivery row truncates the end while the thread row truncates the middle. Full header text and the matching badge preserve continuity. Repeated text in thread search details is redundant but the destinations remain distinguishable, consistent with the approved unchanged palette.

### Recheck and residual risks

I inspected the final fixture and test changes in `d8b7b11f`. The single-thread demo now uses the simulated GitHub client and both scenarios exercise Refresh, failure and Retry. No rendering or naming code changed. The initial screenshots still establish the title, palette and layout behavior. The warning in the original dark overview represents unavailable GitHub data, which now requires simulating an outage. No visual fixes required. Live generation, automatic collision allocation and GitHub polling were outside this visual run. The long suffix was entered manually. No screen-reader or physical-device assessment. Verdict **Passed**.
