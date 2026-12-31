# Experimental flags graphic design review

Independent graphic design reviewer, 2026-12-30. Base `51eabd8`, candidate `efd7b0e9`, final snapshot `14c51c6d`. **Passed.**

## Scope and evidence

I exercised the built web app in Chrome against a disposable local Spindle server with the API contracts, API server and conversation store changes. I compared the Settings dialog with the approved flags walkthrough. No agent or scanner activity was required.

- `graphic-light.png` shows the 1280px layout, keyboard focus on Decision Inbox, both defaults and inactive Save changes.
- `graphic-dark.png` shows the 1440px layout after using General’s theme preview. The flask icon, selected label, row dividers, hover and contextual note follow the existing hierarchy.
- `graphic-failure.png` shows an interrupted save simulated by aborting the update request. The inline message fits above the footer. The draft survived and retry persisted it across reload.
- `graphic-large.png` shows Conflict Prediction focused at 1920px with 125% root text. `graphic-mobile.png` shows stacked controls at 390px with the same enlargement. The note can scroll independently of the actions. No horizontal overflow occurred. Reset and Cancel left the saved value intact.

## Integration checks

**Settings** groups both independent server preferences in one section. The scope note explicitly explains the limits of this build. General theme preview and the mobile section picker continued to work.

**Command palette (⌘K)** searches for either label reached the correct selector with a visible focus outline and preserved its value. The separate results are justified because they target different preferences.

## Findings

**GD-1 · Low · Resolved** — At 125% root text the selected Experimental navigation row was partially below the scroll boundary in `graphic-large.png`. The web Settings owner added nearest-edge scrolling when opening the dialog. I rechecked both palette entries on the rebuilt `14c51c6d` candidate in Chrome at 1920×1080 with 125% text set before opening. The entire active row was visible in both cases (Playwright viewport ratio 1), and focus landed on each requested selector. See `graphic-fixed-inbox.png` and `graphic-fixed-conflicts.png`. The feature test now guards the enlarged text case.

The review covered a quiet workspace. I did not exercise provider streaming or measure loading transitions.
