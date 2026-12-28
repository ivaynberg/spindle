# Claude modes to ignore · Architecture

Independent software architecture reviewer · 2026-12-28 · Base `619f506` · Candidate and reviewed revision `347af59` · **Passed**

### Scope and evidence

Compared the working web build with `docs/ignore-modes.html`. Ran `yarn boundaries`, six Settings unit tests and the two Claude mode scenarios in `e2e/conversation.spec.ts` against temporary homes and simulated providers in Chrome. All passed, including the earlier switch, rejection, retry and restart workflow.

The only new workspace edge runs from `@spindle/settings` to `@spindle/session-events`. Both are domain packages. The settings entry point exposes a read-only mode order from the shared schema and a pure filter. The web app keeps presentation labels and browser storage. No cycles, server imports into browser code, migrations or changes to API authorization, GitHub access or publication.

### Integration checks

- **Settings** — Agents owns the personal browser preference. The draft serializes checked identifiers in schema order. Validation rejects unknown, duplicated or exhaustive lists. Reset and Cancel preserve the existing draft contract. A simulated write failure retained the draft and retry succeeded. Traced the existing storage event listener and same-field conflict check in `apps/web/preferences.ts`.
- **Command palette (⌘K)** — The new action focused the first checkbox. Change Claude mode still focuses the enabled picker. The picker and Shift+Tab use the same filter, retain the current value and remove it after switching away. A single choice allows backward keyboard navigation. The shortcut follows the current build's behavior beyond the original walkthrough.

### Findings

No architecture changes requested. Saving the list sends no mode mutation. A live selection still submits the previous mode through `api.changeMode`. The turn runner checks thread state and provider acceptance before persistence. A rejected switch kept the prior value and explicit retry succeeded. Filtering confers no permission or enforcement authority.

### Recheck and residual risks

No recheck required. Concurrent tab conflicts were inspected in source. No real provider account or production installation was used.
