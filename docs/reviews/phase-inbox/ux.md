# Decision Inbox UX review

Independent UX specialist · 2026-12-30 · Base `51eabd8` · Candidate `683a3bff` · Final `96f204bc` · Passed

The macOS Chrome session used the production web bundle, disposable SQLite store and simulated threads. The feature spans web, session events, conversation storage, API contracts and server, workspace bridge and CLI. I compared the workflow with the confirmed walkthrough.

## Scope and evidence

- I entered the palette command by keyboard. Focus moved to the inbox heading. The count showed two questions. The recommendation still required an explicit choice and Send answer remained disabled initially. See `ux-light.png`, `ux-dark.png` and `ux-mobile.png` for 1280 × 720 and 390 × 780.
- I interrupted one submission with Playwright. The alert described the retained draft and Retry succeeded. An identical replay succeeded and a competing answer failed. A second browser tab removed the answered question. I opened Answered to confirm the selection, returned to Pending and wrote a custom reply. See `ux-failure.png` and `ux-success.png`.
- View thread preserved the draft. After disabling the flag I sent the reply from its thread at narrow width and checked persistence across reload. See `ux-fallback.png`. I also rechecked the existing theme switch and Settings save flow.

## Integration checks

**Settings** — Server scope makes sense because each reply resumes shared work. Disabling the inbox removed its sidebar entry while keeping pending questions answerable.

**Command palette (⌘K)** — Search and Enter opened the inbox with the correct heading focused. Navigation and preference editing serve distinct purposes.

## Findings

**UX-1 · Low** — After a successful retry removed the active button, Chrome reported document.body as the focused element. The status communicated success, but keyboard users could lose their place. The web owner should focus the success status or next pending item when a submitted card disappears, unless the user has already left the inbox. Verify with a keyboard retry.

## Recheck and residual risks

UX-1 resolved on `96f204bc`. I reran the browser workflow. The successful retry moved focus to the confirmation, question headings retained sentence case, and the narrow view remained usable. Captures were refreshed on the recheck. The main workflow passed. Expert inspection covered accessible names and alert semantics without assistive technology or user interviews. I did not exercise live providers, sustained offline operation or real delivery approvals.
