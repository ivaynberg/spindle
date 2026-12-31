# Experimental settings UX review

Independent UX reviewer · 2026-12-30 · Base `51eabd8` · Candidate `efd7b0e9` · Final snapshot `14c51c6d` · **Passed**

I exercised the built web app in Chrome on macOS using a disposable server and database. The changes span web, API contracts, API server and conversation store. I compared the controls, scope note and recovery path with the confirmed Experimental walkthrough.

## Scope and evidence

- At 1280 × 720 I opened Settings from the sidebar, found Experimental and verified the Off defaults and disabled Save action. I previewed Dark in General, returned to Experimental and pressed Escape. The previous theme and Settings button focus returned. See `ux-light.png` and `ux-dark.png`.
- I changed Decision Inbox, reversed it, then changed it again and navigated between sections. I aborted one save in Playwright. The alert explained how to retry and the draft remained intact (`ux-error.png`). Saving again and refreshing restored only Decision Inbox.
- I changed Conflict Prediction and saved an opposing draft from a second tab. The first tab blocked saving until I reloaded the flags. I then saved Conflict Prediction alone. At 390 × 780 I staged a reset, canceled it, reopened the section and confirmed the original selection before saving a reset (`ux-mobile.png`).

## Integration checks

**Settings** fits the existing server preference workflow. The note explains the shared scope and that the underlying features are still in development. The mobile section picker and persistent footer keep both choices actionable.

**Command palette (⌘K)** offers a direct path without altering the draft. I searched each feature name, pressed Enter and checked focus on its named selector. Tab and Shift+Tab moved between the selectors in reading order.

## Findings

No actionable UX defects observed. The existing Save changes action successfully retried the failed write, and the stale draft alert provided a separate recovery action.

## Recheck and residual risks

Passed on final snapshot `14c51c6d`. I repeated the workflows on the rebuilt app, including entering Settings via ⌘K at 125% text size. The active Experimental row was fully in view and Decision Inbox retained keyboard focus. The General theme preview, Escape restoration, retry, stale draft and mobile paths passed again. See `ux-recheck-light.png` and `ux-recheck-dark.png`. These are expert observations using real local saves and a simulated network failure. I checked accessible names and alert semantics without a screen reader. I did not simulate a sustained outage or conduct user interviews.
