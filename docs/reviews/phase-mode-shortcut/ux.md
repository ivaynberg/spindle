# Composer mode shortcut UX review

Independent UX reviewer · 2026-12-28 · base `df86c04` · candidate diff `48dfc0e2` · final diff `17138bab` · **Passed after recheck**

### Scope and evidence

I exercised the built `@spindle/web` app in desktop Chrome with Playwright, a temporary home and simulated providers. The approved walkthrough matched the five-mode cycle, wraparound and normal backward focus movement without a picker. The draft and selection survived cycling. The status region reported Auto after wraparound. Modified keys, repeat, composition and slash autocomplete left the mode unchanged. Both themes showed the draft and current choice in place (`ux966-draft.png`, `ux966-alternate.png`).

A rejected switch kept Manual, the draft and editor focus. The alert named both modes (`ux966-retry.png`). Enter on Retry returned focus to the picker. Switching after settlement preserved the draft. Sending after restart resumed the selected mode.

### Integration checks

- **Settings** — Leaving preferences unchanged is justified. The gesture follows picker availability. Source inspection confirmed that the send preference still governs Enter independently. I did not change saved shortcuts.
- **Command palette (⌘K)** — Searching Change Claude mode showed the field-specific hint (`ux966-palette.png`). Enter focused the picker as expected.

### Findings

UX-1, minor test reliability. The next simulated switch could overlap turn completion after Retry even when the picker was enabled. The implementation author moved the Stop disappearance assertion before the next switch in `e2e/conversation.spec.ts`.

### Recheck and residual risks

Two keyboard Retry runs with the settlement check passed. The final Claude modes test passed on `17138bab` using port 14671. No unresolved UX findings. This expert review did not test real provider latency, offline transitions or spoken screen reader output.
