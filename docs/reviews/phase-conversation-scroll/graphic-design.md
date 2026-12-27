# Graphic design review — conversation scrolling

Independent design reviewer, 2026-12-26. Base `e8d634d`, candidate and final diff `28a36ca4` over `apps/web/timeline.css`, `docs/architecture.md` and `e2e/timeline.spec.ts`. **Passed.**

## Scope and evidence

I ran the built web app in headless Chromium with an isolated home seeded by `e2e/timeline-seed.mts`. I compared the eight-turn checkout conversation with the approved [walkthrough](../../conversation-scroll.html). I scrolled beyond the end, then back through earlier turns in light and dark at 1280 × 720, 1440 × 900 and 1920 × 1080. The last size used an enlarged 18px body font. Document overflow and both pane offsets remained zero. The header stayed at the top, with the composer at approximately 564, 744 and 922px respectively. Compare `design-dark1280end.png` with `design-dark1280up.png` and `design-light1440end.png` with `design-light1440up.png`. The timeline and Latest message stay within the center column, leaving the composer and disabled send control visible.

## Integration checks

- **Settings** — No preference is warranted for keeping the layout stable. Opening General and dismissing with Escape preserved the reading position in both themes, including when partway through the thread. The dialog and disabled Save changes retained their hierarchy (`design-lightsettings.png`, `design-darksettings.png`).
- **Command palette (⌘K)** — The existing Jump to prompt action suffices. I filtered to “smallest” and selected the result in both themes. The focus ring appeared just below the header without moving the panes (`design-darkpalette.png`, `design-darkjump.png`, `design-lightjump.png`).

## Findings and residual risks

No visual regressions or deviations from the approved scroll behavior. No recheck required. This assessment covers the desktop fixture with completed replies. Mobile touch inertia, live provider streaming and OS-level text scaling were outside this visual pass.
