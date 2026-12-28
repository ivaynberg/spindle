# Claude modes to ignore

Independent code complexity review · 2026-12-28 · **Passed**

Base `619f506`, candidate and final reviewed revision `347af59`. Reviewed `@spindle/settings` and `@spindle/web` against the confirmed [walkthrough](../../ignore-modes.html).

### Scope and evidence

Ran `SPINDLE_TEST_PORT=15943 yarn playwright test -g 'Claude modes' --output=/tmp/ign-complex` against the existing build in Chrome with temporary homes and simulated providers. Both tests passed. They covered the earlier full cycle, rejected live change and retry, restart, retained draft, save failure and retry, reload, cancel, reset, single-choice navigation and switching away from an ignored live mode.

### Integration checks

- **Settings** uses one string in the existing browser draft. Toggling rebuilds it in schema order. The existing validator gates Save and persistence. The Agents group drives reset. No component-local copy needs reconciliation after a failed write.
- **Command palette (⌘K)** opens the same preference and focuses the first checkbox without waiting for server settings. Change Claude mode still focuses the picker. Its hint reads the option count, avoiding another filter. Both focus paths passed.

### Findings

No changes required. Previously the web picker derived order from its label map. One new domain dependency supplies schema order, and two settings exports expose that order and the shared filter. Both picker and Shift+Tab include the current mode until the existing change handler confirms a switch. The shortcut checks the resulting count before consuming Tab. No additional async operation or shortcut handler was introduced.

The dialog now has four special focus targets, up from three. Their mutually exclusive flags are derived from one open state. If another target is added, consider passing a single target identifier into the dialog and mapping it to a selector there.

### Remaining coverage

Provider behavior was simulated. Cross-tab conflict handling was inspected in the existing preference path and was not separately exercised.
