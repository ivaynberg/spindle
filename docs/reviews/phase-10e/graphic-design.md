# 10e · Graphic design

Independent graphic design reviewer, 2026-12-26. Base `b13dfd4`, candidate `c33dff2`. Final build `7e80cbd`. **Passed** after recheck.

## Scope and evidence

I exercised the production web build in Chrome on macOS against a disposable server and simulated provider. I used the availability test with instrumented captures on port 15872. I compared the recovery and update states with the walkthrough, excluding installation UI as requested. I checked the magenta S at icon size and decoded both 192 and 512 pixel files. The parent verified standalone launch in Chrome. I did not inspect Safari’s Dock entry or a physical Dock icon.

- `gd-thread.png` and `gd-reconnect.png` show the earlier send, reopen and connection loss flow at 1280 px. The status and recovery action share a clear hierarchy.
- `gd-cold-light.png` and `gd-cold-dark.png` show the centered recovery prompt, identifiable icon and visible focus on Retry. At 390 px the command stays on one line.
- `gd-update-light.png` (1440 px), `gd-update-dark.png` (1920 px), `gd-large.png` (1280 px with 22 px root size) and `gd-update-small.png` (390 px) show the notice directly below the header. Later has less visual weight than Reload. The notice wraps inside the conversation column and the draft remains visible. No document overflow occurred.
- `gd-later.png`, `gd-blocked.png` and `gd-missing.png` show deferral, attachment protection and failed asset verification. Restoring the missing stylesheet and accepting Reload preserved the draft and a single request and reply. This used a simulated build with renamed assets.

## Integration checks

**Settings** — Browser installation needs no saved preference. General retained its existing controls. The quick theme switch applied to the update notice. Cold recovery follows the operating system color scheme before the app can load preferences.

**Command palette (⌘K)** — The browser owns installation. Recovery and update actions stay beside the current connection state. No palette layout or shortcut changed.

## Findings

**GD-1 · Minor** — On a cold thread launch after restart, `gd-invalid.png` and `gd-invalid-wide.png` show duplicate sign-in guidance flush against the panel edge under the recovery strip. Suppress the older paragraph while the recovery strip handles sign-in.

**GD-2 · Minor** — A retry with the server stopped returns to a visually identical prompt in `gd-cold-failed.png`. The walkthrough indicated that the server was still unavailable. Show an explicit failed retry state to confirm the action registered.

## Recheck and residual risks

The feature author resolved both findings in 10e. I reran the instrumented Chrome test on `7e80cbd` against a fresh server on port 15872.

- **GD-1 passed.** The repeated paragraph is absent at 390 and 1440 px. The sign-in form and invalid-link feedback remain legible within a single aligned strip in `gd-final-invalid.png` and `gd-final-invalid-wide.png`.
- **GD-2 passed.** Retry now shows “Still disconnected” above the available button. The message fits both the light desktop and narrow dark prompt in `gd-final-cold-light.png` and `gd-final-cold-dark.png`. Restart and sign-in restored the original thread.

The updated attachment, missing stylesheet, draft and single-history checks also passed. No remaining graphic design findings. Native Safari and Dock display remain outside this review’s evidence.
