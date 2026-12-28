# Claude modes to ignore UX review

Independent UX reviewer · 2026-12-28 · base `619f506` · candidate and reviewed revision `347af59` · **Passed**

### Scope and evidence

I exercised the built web app and settings package in desktop Chrome using Playwright, temporary homes and simulated providers. I extended the last ignored modes scenario in `e2e/conversation.spec.ts` locally with keyboard, navigation and focus checks in both themes. The setting followed the approved [walkthrough](../../ignore-modes.html). Captures include `ux-ignore-light.png`, `ux-ignore-dark.png`, `ux-ignore-error-light.png` and `ux-ignore-error-dark.png`.

### Integration checks

- **Settings** — Agents is appropriate for a browser preference that filters Claude choices. I used Space to toggle Plan and Escape to discard. Selecting all five disabled saving and explained recovery. A simulated storage write failure preserved the choices. Retrying saved them. Reload retained the preference. Reset followed by Cancel preserved the filter, while saving the reset restored all five choices.
- **Command palette (⌘K)** — The settings result focused Auto. Change Claude mode showed one available choice and focused the same filtered picker. These distinct destinations make editing the preference and acting on the thread independently accessible.

### Findings

No blocking or minor UX issues observed. The ignored current Auto remained visible alongside Plan until Shift+Tab selected Plan. The message survived, Auto disappeared, and the next Shift+Tab moved focus backward. Sending a prompt worked. Ignoring the active Plan and Don’t ask kept Plan selected until Shift+Tab wrapped to Auto on the existing thread.

### Recheck and residual risks

No fixes required. The named group, labels, status and alerts were inspected without a screen reader. Real provider accounts, user studies and offline operation were outside this exercise.
