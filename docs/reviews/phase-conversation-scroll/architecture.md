# Conversation scrolling architecture review

- Independent software architecture reviewer, 2026-12-26
- Base `e8d634d`. Candidate and final diff `28a36ca4eb9747f87ead63e76baa0586debf0a93` from `git diff e8d634d -- apps/web/timeline.css docs/architecture.md e2e/timeline.spec.ts | git hash-object --stdin`.
- Built @spindle/web, local simulated thread, headless Chrome on macOS
- **Passed**

## Scope and evidence

Compared the approved conversation-scroll walkthrough with the transcript and timeline components. In `packages/conversation-view/index.tsx`, the article owns follow mode, resize handling and two live regions. The new rule in `apps/web/timeline.css` makes that scroll container the containing block for its absolutely positioned announcements. Vertical overscroll stays local. The rail and Latest message button are siblings outside the article and retain their original positioning. Navigation and inspector overflow rules are unchanged.

I ran `yarn boundaries` and the Playwright timeline spec successfully. The pre-fix log showed 459 px of page overflow. The eight-turn fixture now checks zero page overflow on desktop and phone, positive transcript scrolling, draft retention and mobile composer visibility. Removing a prompt target triggers Retry. Restoring it and retrying returns focus to the target without a server request. The existing keyboard navigation workflow passed.

## Integration checks

- **Settings** — The test opens and dismisses Settings and verifies the same article offset. Layout containment requires no preference, persistence or migration.
- **Command palette (⌘K)** — The existing visibility check in `apps/web/palette.tsx` routes Jump to prompt to the current picker. The timeline focuses with preventScroll and adjusts article scrollTop. The palette path passed. No authorization or confirmation changes apply to this local navigation.

## Findings and residual risks

No findings. Browser styling is the only runtime change. Dependencies, exports, provider calls and storage are unchanged. The implementation scopes containment to the vertical axis required by the walkthrough. I did not test physical touch devices or screen reader speech. No recheck needed.
