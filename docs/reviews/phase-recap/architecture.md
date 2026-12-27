# Return-to-thread recap — architecture

Software architecture reviewer · 2026-12-26 · base `2750d48` · candidate tree `4e70866d` · final tree `ef8c755f`

**Verdict — Passed**

## Scope and evidence

Reviewed the confirmed return walkthrough, staged web app, settings and conversation-view changes against the architecture and package boundaries. Exercised the projected transcript with synthetic events via Node and tsx. The shared fixture Chrome run in `e2e/conversation.spec.ts` passed the 9:59 and 10:00 boundaries, manual reopening, draft preservation, dismissal, fresh reply, off state and recovery after a blocked history read. The boundary check passed. The shared Vitest run passed 193 tests with two skipped.

The browser derives short excerpts from the loaded projection. The timer and dismissal markers store timestamps and positions keyed by thread. Rendering does not append events, touch the draft, invoke a provider, or grant additional access. Retry refetches the existing thread history through the normal client and server path. A changed cursor invalidates the previous result. No CLI, GitHub, schema, dependency edge or service change. The conversation view exports summarize and settings exports validPreference. Both can be tested independently.

## Integration checks

- **Settings** — General is appropriate for browser-local preferences. The default is on at ten minutes. Both storage reads and writes use shared validation, separate from the server compaction policy. The existing preference store retains cross-tab conflict handling.
- **Command palette (⌘K)** — Settings can be opened globally. Manual recap depends on a mounted conversation action and remains available with automatic reminders off. It reads the existing history with the same authority and uses the existing shortcut.

## Findings

- **A1 · Medium · web owner.** A projected prompt ending at 5 followed by a sibling update at 900 still returns an end time of 5. The automatic gate in `apps/web/recap.tsx` can fire early because it uses only the departure and header end. Include recent thread activity and verify an update just before return suppresses the reminder.
- **A2 · Medium · conversation-view owner.** A successful export followed by a failed idle compaction yielded “Export” and “Compaction failed” together when running project and summarize. The final row test in `packages/conversation-view/recap.ts` can associate a failure with an unrelated turn. Scope failures to the selected prompt and verify with a subsequent internal turn.

## Recheck and residual risks

Both findings resolved on `ef8c755f`. A1 now uses the later of thread activity and projected completion, then compares against departure. A2 stops searching for failures at the next user or steering row. Replayed both synthetic histories through project and summarize and supplied the latest event timestamp to dueForRecap. Both retained the successful export, suppressed reminders before the new threshold and allowed them at the boundary. Independently ran six passing tests across recap-policy, conversation-view recap and settings. No new service dependency or permission appeared in the fixes. No live provider or production data was used.
