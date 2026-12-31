# Experimental settings · software architecture

- Independent software architecture reviewer, 2026-12-30
- Base `51eabd8`, candidate `efd7b0e9`, final snapshot `14c51c6d`
- Local macOS build in Chrome, disposable SQLite database, web app, api-contracts, api-server and conversation-store
- **Passed**

## Scope and evidence

Compared the confirmed walkthrough with the working build. Verified the candidate file digest and ran `yarn boundaries`. No workspace edges or package export paths changed. The browser imports the experimental type from api-contracts. Only conversation-store owns SQL. Migration 0032 adds a singleton with two checked, default-off columns and a revision.

Traced Save from the Settings draft through strict boolean and revision validation in api-contracts to the authenticated API in api-server. The store updates both values in one conditional statement. An outdated revision changes no rows. Successful writes notify connected clients. Neither flag grants permissions or invokes agents, Git, GitHub or scanning.

Four focused Vitest checks passed across experimental and environment storage and API contracts, including the earlier environment rules workflow. The experimental Playwright test passed against the built app on port 18496. It aborted one save, verified draft retention and retried successfully. A second tab invalidated a pending edit and the first tab reloaded the current values.

## Integration checks

- **Settings** — Server scope matches the shared Spindle instance. Verified defaults, database reopen, tab switching, independent edits, cancellation and narrow-screen reset.
- **Command palette (⌘K)** — Both name searches focused their corresponding controls. The action only navigates, so the normal Save path and authority checks still apply.

## Findings

No architectural blockers or deviations. The revision guard protects against silent overwrites even when a browser misses a notification.

## Recheck and residual risks

Verified the final snapshot digest and reran the browser test at 125% text size. The selected Settings row scrolled fully into view and both palette focus checks passed. This navigation adjustment changes no storage or authorization behavior. Reopening the store tested persistence. The browser test used a disposable server and simulated transport failure. The future inbox and scanner have no runtime behavior in this scope. **Passed**.
