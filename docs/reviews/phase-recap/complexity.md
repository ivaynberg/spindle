# Return-to-thread recap — code complexity

Independent code complexity reviewer · 2026-12-26 · base `2750d48` · candidate tree `4e70866d` · final feature tree `ef8c755f`

**Verdict — Passed**

## Scope and evidence

Compared the approved walkthrough with the web app, settings and conversation-view diff. Reviewed the shared Chrome fixture run of the return recap test and the unit cases. The test passed early and exact returns, dismissal, manual reopening, draft preservation, a subsequent send, stale refresh, disabling automatic reminders and retry after a failed history load. This was a source and test review, with browser interaction by the implementation and design reviewers.

The candidate adds two public helpers and no dependency edges. Conversation adds 14 lines by delegating the lifecycle and card to a 145-line module. The existing projection and prompt picker supply the turn and text. The view owns one return interval and one displayed cursor, with a pending state for async recovery. On return the captured interval waits for history, checks working state and the saved policy, then opens against the current cursor. A changed cursor hides stale text. Retry reuses the conversation query. No additional request loop, draft handling or model path was introduced.

## Integration checks

- **Settings** — General uses the shared browser store, defaults and validation. The numeric field has one additional validation rule, used for read, edit and save. Reset and cancel reuse the existing flow. The revised conflict display falls back to the numeric value.
- **Command palette (⌘K)** — Both actions use the existing filtered results and keyboard handling. The mounted conversation provides the manual action and the existing General dialog provides the preference. This keeps auto timing and dismissal out of manual availability.

## Findings

| Field | Record |
| --- | --- |
| C1 · Moderate | Automatic error branch skips dismissal |
| Evidence | In the return effect in `apps/web/recap.tsx`, failed history short-circuits the marker comparison. |
| Expected and observed | Dismiss a prompt and return after the delay while offline. Even with the same cached prompt, the error branch opens the card again. |
| Consequence | A transient error overrides a prior dismissal without a new turn. |
| Recommendation | Apply dismissal before choosing the automatic error or summary state. Keep manual retry independent. |
| Disposition | Implementation author, fixed in `ef8c755f` |
| Verification | The policy tests passed for missing, same and changed prompts. |

| Field | Record |
| --- | --- |
| C2 · Minor | Numeric delay conflict omits saved value |
| Evidence | In `apps/web/settings.tsx`, the conflict notice looks up the value in an empty recapMinutes options map. |
| Expected and observed | A concurrent delay edit should show the other tab’s value. The enum lookup returns undefined. |
| Consequence | Users cannot see which delay they are adopting. |
| Recommendation | Fall back to the validated saved value when no label exists. |
| Disposition | Implementation author, fixed in `ef8c755f` |
| Verification | Inspected the numeric fallback and existing use-saved handler. Both read latest[conflict]. |

## Recheck and residual risks

Rechecked `ef8c755f`. Automatic decisions now go through dueForRecap before choosing error or summary content. Manual invocation remains separate. The recap no longer shares its sibling’s key, failure attribution stops at the next prompt, sibling activity restarts the delay, and Refresh and Retry move focus to the persistent panel. Ran the policy, excerpt and settings unit suites on the integrated workspace with identical feature modules. All six tests passed. Cross-tab conflict evidence is source inspection only. No remaining complexity blockers.
