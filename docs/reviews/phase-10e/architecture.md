# 10e · Software architecture

Independent architecture reviewer, 2026-12-26. Base `b13dfd4`, candidate `c33dff2`. **Passed** after rechecking 10e-A1 on final revision `7e80cbd`.

## Scope and evidence

Reviewed the walkthrough with the user’s narrower scope against the production Vite build, manifest, recovery worker and `@spindle/web` on macOS. No workspace edges, public package exports, server APIs, SQLite migrations, provider access or publication permissions changed. The client owns the recovery document and build checks. The CLI still starts the server on loopback and the server still owns authorization, turn execution and durable history.

Traced a send through the composer, authenticated API, submission lookup, store.begin and server-side turn activation. Closing the window drops the socket. Reconnection obtains a fresh ticket, reads the persisted history and invalidates queries without replaying the send. The composer restores text from tab-scoped session storage. The worker only handles GET navigations to the app’s routes. The client explicitly disables mutation retries and paused offline writes. No response cache or background sync was added.

I exercised the production build with disposable data in Chrome. Reusing a consumed launch key and requesting a ticket from a foreign origin both returned 403. With the worker active and the browser offline, API, attachment, ticket and login requests all failed at the network boundary. Cache Storage remained empty. On recheck, the nonce-protected Retry button reported a failed probe offline, then restored the app after network recovery. It probes the public document and reloads the original route. A server restart requires a new one-time login. This extra step preserves the existing authorization boundary omitted in the simulation. Reviewed the passing availability test covering a fixture turn, reconnect, attachment protection, missing stylesheet, update and draft retention. The implementation author exercised Chrome standalone launch. Safari installation remains unverified.

## Integration checks

**Settings** — The browser owns installation. No new preference or persistence boundary is needed. The existing unsaved preference workflow exposed 10e-A1.

**Command palette (⌘K)** — Browser installation is outside the confirmed scope. Retry and Reload are contextual controls. No new command, shortcut, alternate authorization path or automatic action appeared.

## Findings

| Field | Record |
| --- | --- |
| ID and severity | 10e-A1 · Major |
| Evidence | In Chrome, hold the stylesheet HEAD request during Reload, open Settings, choose Dark and release the request. |
| Expected and observed | The old check should yield to the new interaction. In `apps/web/availability.tsx` it reloaded the window and discarded the unsaved selection. |
| Consequence | A slow response can interrupt a later interaction, including a dialog opened after clicking Reload. |
| Recommendation | Cancel obsolete checks and revalidate the active view and open dialogs immediately before navigation. |
| Disposition | Implementation owner, 10e. Fixed with request cancellation, route, visibility and dialog guards and a regression test. |
| Verification | Reproduced against `c33dff2` with a disposable build and a held network response. Repeated the same scenario in Chrome on the rebuilt candidate. Confirmed both automatic and manual probes share the five-second deadline and still honor caller cancellation. The original document remained open, Settings stayed visible and Dark retained its unsaved selection. |
