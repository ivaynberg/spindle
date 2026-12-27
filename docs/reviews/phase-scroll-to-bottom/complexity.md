# Scroll to bottom complexity review

Independent code complexity reviewer, 2026-12-26. **Passed** on base `e8d634d`, candidate and final diff `cff8b61f` from `git diff e8d634d -- apps/web packages/conversation-view docs/architecture.md e2e | git hash-object --stdin`.

## Scope and evidence

I compared the approved walkthrough with the production web build sources in `@spindle/web` and `@spindle/conversation-view`. I reran the three conversation view unit tests successfully and checked the passing Chrome results for timeline, history, palette, disconnected turn recovery and keyboard activity expansion. The existing simulated fixtures cover a topmost history match, a 12 px scroll, a mobile prompt jump and draft retention without introducing a new server or provider.

Previously the click only changed follow state, which could leave a highlighted search result in place. The shared handler now scrolls the article directly, focuses it without scrolling the page and resumes following. The added layout effect handles search matches that generate no scroll event. The existing resize observer watches both content and viewport. The timeline's separate 40 px tolerance chooses the active prompt and does not control button availability.

## Integration checks

- **Settings** uses the system motion preference. CSS handles the 7 px movement and 190/150 ms transitions, with no timers, additional preference state or persistence. The reduced motion test checks that only the shared button's filter transition remains.
- **Command palette (⌘K)** checks visibility and native disabled state, then clicks the existing button. It shares the action and keyboard binding infrastructure. Disabled state blocks invocation during exit even while the fade remains visible.

## Findings

No findings. The change adds one measurement helper and one layout effect, retaining the existing follow state. It adds no dependencies, public props, asynchronous action chains or separate animation state.

## Recheck and residual risks

Passed without revisions. This review used code, unit tests and recorded browser test results. Physical touch gestures and browser engines beyond Chromium were outside its scope.
