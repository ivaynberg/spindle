# Experimental flags — code complexity review

- Independent Codex complexity reviewer, 2026-12-30
- Base `51eabd8`, candidate `efd7b0e9`, final snapshot `14c51c6d`
- Local production web build in Chrome with a disposable Spindle server and SQLite store. Reviewed web, API contracts, API server and conversation store.
- Verdict — Passed

## Scope and evidence

Compared the confirmed flags walkthrough to the implemented draft, focus, save and failure paths. Ran `e2e/experimental.spec.ts` with an isolated port. The browser scenario passed for both palette entries, General tab navigation, reverted edits, an aborted request and retry, reload, concurrent saves and the 390 px section picker, reset and cancel. Both experimental and existing environment store tests passed, including database reopen and stale writes.

## Integration checks

- **Settings** — Server scope fits the shared workspace. One optional draft carries both booleans and the original revision. Returning both values to their saved state removes the draft. A failed mutation keeps it available for retry. Concurrent edits disable saving until the user reloads the section.
- **Command palette (⌘K)** — The field list supplies keys and labels to both the selectors and the search results. Both use one navigation handler and the existing dialog focus effect. The browser verified that navigation leaves values unchanged.

## Findings

No required changes. The Settings module grew from 1,030 to 1,110 lines. Its focus selector gained one conditional for the entire flag group. Further flags can reuse that path. The two controls share rendering in `experimental.tsx`, one validated mutation and one revision-checked SQL update. The save path adds one awaited request within the existing error handler. There are no new workspace dependencies or separate shortcut listeners.

## Recheck and residual risks

Rechecked the final visibility fix. One scroll call in the existing modal opening effect reveals the selected tab without new state or listeners. The browser scenario passed again with the new 125% text visibility assertion. Changing a factory default would require checking the SQL initializer and the Settings reset values together. The tests exercise both. No live agent behavior was evaluated because only preference storage ships here.
