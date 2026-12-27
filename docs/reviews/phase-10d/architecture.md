# 10d · Software architecture

Independent architecture reviewer, 2026-12-26. Base `87063fc`, candidate `6128bfa`. Final revision `66c58a2`. **Passed** after both eligibility fixes.

## Scope and evidence

Reviewed the approved idle walkthrough against the macOS working build, API contracts, server, conversation store, session events, turn runner, conversation projection and view. The dependency graph and public package exports stayed unchanged. `yarn boundaries` passed. No browser-to-provider dependency, additional CLI authority or GitHub write path was introduced.

Seven fixture suites passed all 30 tests, covering API and runner idle behavior, Codex and Claude adapters, execution capacity, queues and sibling questions. The simulated Codex process acknowledged a native request and provided a boundary before a delayed matching terminal event. The server retained racing input until success, then sent it once. Reopening a saved execution reconciled its identity and preserved earlier messages. An unsupported Claude command, incomplete telemetry, a newer prompt and occupied capacity prevented dispatch. Failure released the execution and blocked automatic replay. The existing Codex adapter checks thread and turn identity, and ambiguous recovery pauses for review. Claude checks command discovery, session ID, compact boundary and success.

## Integration checks

**Settings** — The authenticated server owns the opt-in. Migration 0030 defaults it off, appropriate for quota use. Revision-checked writes survive reopening and reject stale updates. The runner rechecks policy, spare capacity and transcript position in a transaction after asynchronous discovery. The 15-minute and 80% thresholds match the walkthrough.

**Command palette (⌘K)** — The settings result selects Agents and focuses the policy without changing it. Compact now uses the composer catalog, active thread, saved provider session and existing manual send path independently of the idle setting. The original draft remains separate. This review traced the browser code and exercised the server with fixtures.

## Findings

- **10d-ARCH-1 · Minor.** An in-memory Codex session with 95% usage and an hour-old successful turn yielded one candidate. Setting an expired snooze reduced the count to zero. The equality check in `packages/conversation-store/idle.ts` excludes expired timestamps that `apps/web/thread-status.tsx` treats as awake. Compare the timestamp with the current time and cover both sides of expiry. Owner is the 10d implementer.
- **10d-ARCH-2 · Minor.** Sending a sibling message 30 minutes ago to the same idle fixture reduced the count from one to zero. Requiring the last event to be done makes the exclusion permanent until another turn finishes. Check the last non-sibling event for success while retaining the actual latest timestamp and position for inactivity and dispatch. Owner is the 10d implementer.

## Recheck and residual risks

Rechecked both findings on `66c58a2`. The recorded wake time now blocks only future snoozes. Sibling activity resets the idle timer and invalidates stale claims while preserving the last native outcome. All 31 tests across the same seven suites passed, including the new regression test covering both fixes. No live providers, real credentials, production workspaces or hardened deployment probes were used. Process fixtures cannot establish quota cost or support across arbitrary provider versions.
