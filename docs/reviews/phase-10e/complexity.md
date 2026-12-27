# 10e · Code complexity

Independent code complexity reviewer, 2026-12-26. Base `b13dfd4`, candidate `c33dff2`, final revision `7e80cbd`. **Passed** after rechecking CX-1.

## Scope and evidence

Reviewed the narrowed walkthrough, production Vite build on macOS, `@spindle/web` callers and availability test. The main entry grew from 920 to 933 lines. The 177-line availability module keeps update detection, session renewal and notices together without new workspace dependencies. The standalone recovery document needs no React bundle or application data. Its Retry probes the public document and reloads the same route. In an already open window Retry disposes the old socket and timer before reconnecting. Both login paths use the same credential exchange.

Traced the existing send and return flow through the composer, session draft and history refresh. Reload shares the background asset comparison, checks for an active dialog, a changed route, pending writes and unsaved edits after the asynchronous request, then lets the browser load the current document. Unmount aborts the check. No send or offline replay runs on this path. Reviewed the fixture coverage for failed retry, reauthentication, attachment protection, an unavailable stylesheet, opening Settings during a delayed check, draft retention and one continuous conversation.

## Integration checks

**Settings** — The browser owns installation. General adds no preference or duplicate defaults. The delayed reload guard covers the existing Settings dialog and its pending edits.

**Command palette (⌘K)** — Native installation stays in the browser. Recovery and update actions appear only in their relevant states, without separate shortcut or palette eligibility logic.

## Findings

**CX-1 · Minor · Resolved by the implementation author.** In `apps/web/availability.tsx`, an unanswered background request kept the in-flight guard set indefinitely. Later timer and visibility events could no longer check for a new build. Only manual checks had a deadline. I recommended moving the five-second deadline into the shared asset check while retaining caller cancellation.

## Recheck and residual risks

I held the first public index request in Chrome against an isolated loopback server, waited 5.7 seconds and triggered a visibility change. The original build issued one request. On `7e80cbd`, the deadline released the guard and Chrome issued a second request while the session stayed connected. CX-1 passed. I did not exercise native Safari installation or the Dock. The implementation author separately tested Chrome standalone launch.
