# Composer mode shortcut · Architecture

Independent architecture reviewer · 2026-12-28 · Base `df86c04` · Candidate `48dfc0e2` · Final diff `17138bab` · @spindle/web · **Passed**

## Scope and evidence

Compared the approved Shift+Tab walkthrough with the production web build in Chrome using disposable CLI fixtures. The Claude modes Playwright scenario passed, including unavailable-client navigation, draft wraparound and selection, autocomplete priority, rejected live change, retry, manual picker changes and restart with the saved mode. The turn-runner modes test and workspace boundary checks passed.

## Integration checks

- **Settings** — Keeping preferences unchanged is justified. The message field follows picker availability. Draft changes share the existing session-scoped client and model selection. The shortcut leaves send preferences alone.
- **Command palette (⌘K)** — Verified the new hint and focus transfer in Chrome. The existing action checks for an enabled picker and only moves focus, preserving the same permission and confirmation path.

## Findings

No findings. The browser shares picker order and callbacks. The server checks lifecycle availability in `packages/api-server/index.ts` and rejects concurrent or stale transitions in `packages/turn-runner/index.ts`. Live requests require adapter acknowledgement. Idle changes check Claude capabilities. Only then does the store update the Claude session. Rejection leaves the old value available for retry. The runner cancels a live process if persistence fails. No new workspace dependency, public package export, migration or browser authority was introduced.

## Recheck and residual risks

Rechecked the final test ordering. The Chrome scenario passed with the Stop assertion waiting for fixture completion before the next shortcut. The application build was unchanged. Provider responses were simulated. Real Claude authorization and external side effects were outside this review.
