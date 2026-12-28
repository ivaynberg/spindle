# Composer mode shortcut · Graphic design

Independent graphic design reviewer, 2026-12-28. Base `df86c04`, candidate diff `48dfc0e2`, final `17138bab` (test timing only). **Passed.**

### Scope and evidence

I exercised the built @spindle/web in Chrome with disposable simulated providers and compared it with the approved walkthrough. I checked the draft at 1280, the active thread at 1440 and recovery at 1920 pixels in both themes. Separate runs used 125% page magnification. Both themes passed the mode cycle, wraparound, selection retention, unsupported client, rejection, retry, command completion guard and restart/resume checks.

### Integration checks

- **Settings** stays unchanged. The existing Mode control visibly reports the local selection. The shortcut needs no additional configurable row or persistent badge. I checked the settings specification and diff.
- **⌘K** retains the action name and focus behavior. The message-field qualifier fits under the label and leaves the Enter indicator clear in `design-light-palette.png`, `design-dark-palette.png` and `design-dark-zoom-palette.png`.

### Findings

No visual defects found. The selected text and composer outline remain visible after wraparound in `design-light-draft.png`. Rejection names the retained mode above the draft, separate from the Retry control in `design-dark-error.png` and `design-light-zoom.png`. The confirmed selection appears in the existing footer in `design-dark-plan.png`. These match the walkthrough's intended hierarchy.

### Recheck and residual risks

No design fixes needed. The final test synchronization change leaves the build unchanged. I did not assess physical mobile devices, font-only scaling or a real Claude session.
