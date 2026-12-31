# Automatic Conflict Coordination UX review

Independent UX reviewer · 2026-12-30 · Base `51eabd8` · Previous snapshot `69d79a6b` · Candidate `56d534c4` · Final snapshot `09a001f6` · **Passed**

I compared the approved simulated walkthrough (`ux-prototype.png`) with the production web build in Chrome on macOS. I used a disposable Spindle server, two Git checkouts and the installed workspace CLIs. The feature spans web, API contracts and server, session events, conversation storage, workspace bridge and CLI.

## Scope and evidence

- With prediction enabled and coordination off, the inspector detected a conflict and the thread inbox remained empty. After opt-in I forced a database write failure. Retry notices saved one shared notice (`ux-failure.png`, `ux-waiting.png`).
- Two CLI claims produced a disagreement. The light comparison showed the existing changes and **Decide in thread** opened the ownership question with Send disabled until selection (`ux-light.png`, `ux-fallback.png`).
- I enabled Decision Inbox, selected the owner at 390 × 780 and submitted the decision. Both thread inboxes reported the same owner. The dark comparison distinguished the shared decision from verified resolution (`ux-phone.png`, `ux-dark.png`). Removing the overlap and refreshing marked it resolved.
- I also exercised the existing Settings draft, theme switch, inspector and comparison refresh. The walkthrough simulated agent actions. I used CLI proposals without live providers. This expert review did not include user interviews, screen reader output or a sustained offline session.

## Integration checks

**Settings** correctly makes message delivery an explicit server opt-in. I checked Off by default, enabled it, then disabled prediction and verified coordination became disabled and Off. Saving hid the inspector trigger and thread notices. See `ux-settings.png`.

**Command palette (⌘K)** reached the new preference and focused the prediction prerequisite after opt-out. Searching for Show possible conflicts and pressing Enter opened the same comparison as the inspector. Keeping these separate avoids changing preferences while navigating.

## Findings

**UX-1 · Low · Web owner.** After retrying delivery and after submitting an ownership decision from the inbox, Chrome reported the body as the focused element. The pending list became empty without naming the chosen owner on the original candidate. Keyboard users can lose their place. Consider focusing a status receipt when the initiating control disappears and naming the saved owner after submission. Verify with keyboard activation of both actions. Nonblocking on `56d534c4` because the saved outcome is visible in the comparison and both thread inboxes.

## Recheck and residual risks

**UX-1 resolved on `09a001f6`.** I repeated the full workflow. Retry focused “Notices saved to both threads” and the inbox focused a receipt identifying the task and Reorganize Settings as the owner (`ux-waiting.png`, `ux-sent.png`). The prerequisite still received focus after disabling prediction. Coordination was tested with two participants and one overlap.
