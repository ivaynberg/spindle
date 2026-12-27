# Idle context compaction · Code complexity

**Passed** by the independent complexity reviewer on 2026-12-26. Base `87063fc`, candidate `6128bfa`, final recheck `66c58a2`.

### Scope and evidence

Reviewed the confirmed 10d walkthrough and the sources backing the local web build. Traced the API server timer through the turn runner, conversation store, session events, transcript projection and conversation view. Compared the API contracts and web command handlers with the base. No workspace dependencies changed. The runner grew by 33 lines net. The 68-line store module keeps the eligibility query and transactional claim together.

All 27 tests passed across the idle runner, execution store, sibling questions and both provider adapter suites using local fixtures. These covered input arriving during discovery, insufficient usage or missing limits, unsupported Claude commands, priority, failure, restart and retained history. Earlier slot scheduling, question waits and provider recovery still passed.

### Integration checks

**Settings** — Server scope matches the process that schedules requests. The migration defaults to off and the Agents control explains quota, 15 idle minutes and 80% usage. The draft shares the existing save, reset, conflict and retry workflow. The store owns the thresholds used for dispatch.

**Command palette (⌘K)** — The policy action focuses the same Agents field. Compact now uses the composer command query and existing manual mutation, preserving the draft. The palette checks the active thread before offering the action. Both actions share the existing shortcut and can be distinguished from other actions with the same destination.

### Findings and recheck

No actionable complexity findings. The checks around asynchronous discovery serve distinct purposes. The first avoids unnecessary provider calls. The transactional recheck uses the same query and transcript position to reject stale work. A racing plain text send after the claim uses the existing queue. Recovery reuses saved dispatch and turn identity, with Codex requiring a confirmed compaction item and terminal result. No separate retry loop was introduced.

Rechecked the scheduler diff at `66c58a2`. The new regression test passed for expired snoozes, fresh sibling messages and stale candidate rejection. I inspected the delayed acknowledgement API test and browser coverage without running them independently. Live provider quota and large-database query costs were outside this review.
