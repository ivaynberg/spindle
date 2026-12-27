# Idle context compaction · UX

**Passed** by the independent UX reviewer on 2026-12-26. Base `87063fc`, candidate `6128bfa`, final reviewed revision `66c58a2`.

### Scope and evidence

Compared the confirmed 10d walkthrough with the production web build in Chrome at 1280 × 800 using temporary homes and a simulated Codex CLI. Both focused Playwright scenarios passed. The six API server and turn runner checks passed, covering delayed confirmation, queued input, restart, provider failure, usage thresholds, missing limits and unsupported commands. The earlier conversation workflow still supported sending, retrying, reloading and reading the original prompt.

### Integration checks

- **Settings** — The Agents control explained server scope, 15 idle minutes, 80% usage and quota risk. Off was the starting value. Saving survived reload, resetting staged Off, and cancelling discarded the reset. An intercepted save failure displayed a retry explanation and kept the edited value.
- **Command palette** — With a draft present, ⌘K and “compact” returned distinct Settings and current-thread actions in both themes. Enter focused the policy. Escape returned to the message field with its draft intact. Compact now worked independently while the policy was off. The shared command hook checks provider support and blocks unavailable sessions. Manual failure and Retry preserved the draft. Captures in the separate UX archive are `light-agents.png`, `dark-agents.png`, `light-palette.png` and `dark-palette.png`.

### Findings and residual risks

No blocking UX findings. The automatic progress and completion labels distinguish background work from manual actions. The server tests supplied timing and restart evidence. I did not run a live quota-consuming provider, wait 15 minutes in Chrome, use a screen reader or conduct user studies.

Rechecked the scheduler-only change at `66c58a2`. All six idle runner tests passed. Active snoozes postpone work until expiry, and a fresh sibling message restarts the idle period without permanently excluding the thread. The previous selection becomes stale, preserving the new message. Settings and command palette code were unchanged. UX approval stands.
