# Scroll to bottom architecture review

Independent software architecture reviewer, 2026-12-26. **Passed**. Base `e8d634d`, candidate and final diff `cff8b61f0423af2244ebeaf555f0cfa0818d4848` from `git diff e8d634d -- apps/web packages/conversation-view docs/architecture.md e2e | git hash-object --stdin`.

## Scope and evidence

I compared the approved scroll-to-bottom walkthrough with the local production build in headless Chromium using an isolated home seeded by `e2e/timeline-seed.mts`. I sent a simulated ninth turn. The reading position stayed at 120 px while the reply arrived. The button returned the conversation to 857 px while document and side pane offsets remained zero. I observed intermediate opacity on entry and exit, immediate disabling on exit and a final hidden position 7 px down.

I ran the workspace boundary check and six passing tests covering conversation-view and web reply rendering. I also reviewed passing history, timeline and palette browser test results. The search flow covers an offline lookup, failed request, retry and opening an early result. Measuring the article after match positioning handles a first result at zero without waiting for a scroll event.

## Integration checks

- **Settings** uses the existing system motion preference through CSS. The 190 ms entry and 150 ms exit apply only with no motion restriction. Reduced motion and Settings position preservation are covered in the timeline test. There is no new stored preference.
- **Command palette (⌘K)** checks visibility and disabled state, then clicks the same control. The disabled guard excludes a fading button. The existing palette binding remains in effect. The action changes focus and scroll locally and requires no server authorization or confirmation.

## Findings

No findings. The conversation-view package owns follow state and disconnects its resize observer on cleanup. The web app provides styling and command discovery. Package dependencies, exports, provider execution, storage and server APIs are unchanged. Neither the button nor the palette action sends a turn or retries work.

## Recheck and residual risks

No changes required. The runtime pass used simulated data in Chromium. Other browser engines and physical touch gestures were outside this review.
