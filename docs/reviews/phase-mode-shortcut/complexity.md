# Shift+Tab in the composer

Independent code complexity reviewer · 2026-12-28 · **Passed**

Base `df86c04`, candidate and final diff `17138bab`. Reviewed the built @spindle/web client in desktop Chrome with simulated providers.

### Scope and evidence

Compared the approved walkthrough with the textarea, mode picker, draft selection, live mutation and palette. Ran `SPINDLE_TEST_PORT=14674 yarn playwright test -g 'Claude modes' --output=/tmp/complex966` successfully. The existing send and resume fixture also exercised fallback navigation, five-mode wraparound, selection preservation, extra modifiers, composition, repeat, autocomplete, rejection and retry.

### Integration checks

- **Settings** stays unchanged. The gesture belongs to the message field and uses the existing mode and client defaults. It adds no preference or storage key.
- **Command palette (⌘K)** retains the existing picker focus action. The fixture verified the new contextual hint and focus. No second shortcut handler is registered.

### Findings

No defects found. The composer adds three conditional branches for Tab routing. The eligibility checks and wraparound stay in one new module helper, with no new package dependency. The picker and shortcut share one ordered list. The old inline draft callback moved into `useModels`, preserving the selected client and model. Live changes still enter `useClaudeMode.change`, which checks for an in-flight mutation, submits the previous and requested modes, and refreshes the thread. A rejection leaves the confirmed mode intact and Retry uses the same handler. No parallel state or recovery path was added.

### Recheck and residual risks

Passed on the reviewed diff. Offline and stopping guards were checked in source. No real Claude session or physical IME was used.
