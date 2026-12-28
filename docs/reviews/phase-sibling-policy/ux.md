# Sibling threads permission · UX review

Independent UX reviewer, 2026-12-28. Base `df86c04`, initial diff `29aea6cd`. Final diff `fa5692c1`. **Passed**.

## Scope and evidence

Compared the confirmed walkthrough with the local apps/web production build in Chrome using Playwright, a temporary home and simulated agents. Sent an opening message, changed the permission, manually added a sibling and sent a second message. The new-thread draft and the composer had no selector. The inspector placed one native, labelled selector beneath the task name. The new sibling showed the saved Never value. Stopping the server disabled editing.

Reviewed desktop light and dark at 1280 × 850 (`sibux-light.png`, `sibux-dark.png`) and narrow dark at 390 × 800 (`sibux-mobile.png`). The inspector retained the task scope explanation and a visible focus outline. This was expert inspection with accessibility tree checks. No screen reader or live provider was exercised.

## Integration checks

- **Settings** kept Ask me first in Parallel work after this task changed to Never. Its guidance directed me to Sibling threads in the thread inspector. This preserves the distinction between the server default and a saved task choice.
- **Command palette (⌘K)** opened the narrow inspector and focused Sibling threads using keyboard search and Enter. All three options were present. The value stayed Never and closing the panel preserved the draft.

## Findings

UX-1, minor, implementation owner. Aborting one decide request left the prior value intact and raised a Failed to fetch alert. That message omitted the retry step shown in the walkthrough. Selecting Never again succeeded and cleared the alert. Give the user the failed action and the retry instruction inline.

## Recheck and residual risks

Replayed the workflows on the rebuilt `fa5692c1` candidate. UX-1 resolved. The alert now says “Couldn’t save. Choose the option again.” (`sibux-error.png`). Retrying saved Never, cleared the error and preserved the default. No regressions observed.
