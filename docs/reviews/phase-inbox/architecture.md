# Decision Inbox architecture review

Independent software architect · 2026-12-30 · Base `51eabd8` · Candidate `683a3bff` · Final snapshot `96f204bc` · **Passed**

Reviewed the built web client in Chrome on macOS, workspace CLI and bridge, API contracts and server, session events and conversation store against the confirmed walkthrough, architecture and security model.

## Scope and evidence

Verified the snapshot digest and ran `yarn boundaries`. No new package edges or browser access to server code. Session events exports the question validator and decision types. The bridge identifies the caller by authenticated workspace socket. The active execution check and per-thread request key protect creation. Migration 0033 limits each thread to one pending question and cascades deletion.

Traced the answer mutation from the web client through the authenticated router and lifecycle checks. The server derives the destination from the decision. The conditional update, execution enqueue and transcript write share the immediate transaction in conversation-store. A busy turn rolls the answer back. A repeat of the same answer returns without activating a second turn. Conflicting replies fail. Document access and delivery links retain their original approval flows. No new GitHub or local publication authority.

Nine Vitest checks passed across decisions, assignments and workspace bridge, including earlier grant checks and competing local pushes. The inbox Playwright scenario passed using a disposable SQLite store and simulated agent. It covered an aborted save, retry, replay, conflicting answer and a second tab observing resolution.

## Integration checks

**Settings** correctly owns the shared server flag. Disabling prevents new requests, hides the inbox, and preserves existing questions in their thread. Verified the custom reply after disabling and reloading.

**Command palette (⌘K)** opens the same inbox from the enabled action. The settings shortcut remains independently available. Verified keyboard entry in Chrome and inspected the flag guard. Neither entry confers approval.

## Findings

No blocking findings. The tests and transaction trace support single delivery and preservation of existing permission boundaries.

## Recheck and residual risks

Rechecked the final digest and the presentation changes for receipt focus and duplicate labels. The inbox browser scenario passed again on `96f204bc`. The changes preserve the transaction and authorization boundaries. Live provider sandbox access and performance with a large answered history were not tested. The list query currently reads all unarchived answers when enabled. Measure refresh cost as history grows.
