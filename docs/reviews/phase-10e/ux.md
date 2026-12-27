# 10e · User experience

Independent UX specialist, 2026-12-26. Base `b13dfd4`, candidate `c33dff2`, final `7e80cbd`. **Passed after recheck.**

## Scope and evidence

Compared the walkthrough with the user’s reduced scope. Exercised the built web UI on macOS in Chrome at 1280 × 720 in both themes using disposable copies of the build, SQLite homes and the simulated agent. Adapted the availability scenario to press keys, inspect focus and capture the connection, disconnected launch, sign-in and update states. Both runs passed the workflow assertions when the changed build was published after the initial connection check settled. An earlier immediate visibility event coinciding with the first check did not surface the update within 55 seconds.

Sending a message, closing the page and returning to the thread produced one request and one reply. Stopping the server preserved the transcript and exposed Retry. On a cold navigation Tab reached Retry. After restart an incorrect link produced an alert, the fresh link restored the thread and focus moved to Message. Later left the draft editable. A pending attachment and a missing stylesheet each prevented reload. Restoring both asset paths and pressing Enter on Reload preserved the draft without replay.

## Integration checks

**Settings** — General had no installation control in either theme. The browser owns installation and no preference is needed. Escape returned focus to Settings. The saved dark theme survived reconnection.

**Command palette (⌘K)** — Searching for Install Spindle exposed no installation action. Keeping installation native and Retry and Reload beside their status messages matches the requested scope. Escape dismissed the palette.

## Findings

- **UX1 · Minor**. After a failed cold Retry the worker reproduced the same document without the walkthrough’s failed-attempt feedback. After restart a second paragraph on a thread route repeated the sign-in instruction without the paste option. Show a distinct failed-attempt cue and a single sign-in instruction. Owner 10e implementation.
- **UX2 · Minor**. In both themes pressing Enter on Later or on Reload with an unsent attachment moved focus to the document body. Restore focus to the composer or persistent action on deferral and retain it on blocked reload so keyboard users can continue directly. Owner 10e implementation.

## Recheck and residual risks

I repeated the full workflow on `7e80cbd` in Chrome with explicit focus assertions in both themes. Both runs passed. UX1 resolved. Retry displayed “Still disconnected” and regained focus when the server was down. Only one sign-in instruction appeared after restart. UX2 resolved. Later focused Message and a blocked Reload kept focus on Reload. The unsent draft survived the successful reload with one request and one reply. Updates published during an existing check may take until the next minute’s check to appear.

This assessment covered browser windows. The implementation author separately exercised Chrome standalone launch. Native Safari installation, VoiceOver and user research were outside this run.
