# Claude modes to ignore · Graphic design

Independent graphic design reviewer, 2026-12-28. Base `619f506`, candidate and assessed revision `347af59`. **Passed.**

### Scope and evidence

I exercised the built @spindle/web app and @spindle/settings preference in Chrome with temporary homes and simulated providers. I compared the Agents section with the approved [walkthrough](../../ignore-modes.html). In each theme I checked the new draft, palette, focus, hover, selection, validation, failed browser storage write, retry, Shift+Tab and reset. I used 1280×800, 1440×900, 1920×1080 with 125% root text, and 390×780.

### Integration checks

- **Settings** fits the personal preference beside Default agent. The group heading, two columns and separate available list follow the walkthrough. Focus surrounds Auto in `design-light-initial.png`. Check marks and the preview distinguish ignored and remaining modes in `design-dark-checked.png`. Enlarged text preserves the columns and the content scrolls behind a fixed action row (`design-light-zoom.png`).
- **⌘K** gives the preference a separate destination from Change Claude mode. Its Agents breadcrumb and the single-choice hint fit in the existing palette (`design-light-palette.png`, `design-dark-picker.png`). Enter focused the picker in both themes.

### Findings

No new visual defects found. On mobile the warning and disabled Save remain distinct (`design-dark-invalid.png`). A simulated write failure kept the checked values and displayed recovery text above the enabled action (`design-light-failure.png`). Retry preserved Auto, then Shift+Tab displayed Plan with the draft intact (`design-light-auto.png`, `design-light-plan.png`). Reset cleared the checks. The existing narrow Client and Model controls truncate their values in this layout. The Mode label and selection remained readable.

### Recheck and residual risks

No design changes requested. Screenshots use desktop Chrome emulation. I did not test native mobile menus, physical devices or live provider traffic.
