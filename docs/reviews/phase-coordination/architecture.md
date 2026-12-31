# Automatic Conflict Coordination architecture review

Independent software architecture reviewer · 2026-12-30 · Base `51eabd8` · Previous snapshot `69d79a6b` · Candidate `56d534c4` · Final snapshot `09a001f6` · **Passed**

## Scope and evidence

Verified the file digest and compared the approved simulation with the local Chrome build on macOS. Reviewed web, API contracts, API server, session events, conversation store, workspace bridge and workspace CLI. The existing workspace graph supports these changes. No additional runtime dependency or package entry point is needed. The browser uses contract types and authenticated actions. SQLite stays within the store. `yarn boundaries` passed.

Traced the scan mutation from the active thread through the server's settings checks, lifecycle membership validation and the transaction in `packages/conversation-store/coordination.ts`. Migration 0034 enforces one active record per task, ordered thread pair, repository, file, base and line. The scanner derives the pair from the server's stable thread order. The shared row gives both inboxes the same ID without two independent deliveries. Complete rescans retire absent overlaps and recurrence creates a new ID.

Five focused Vitest checks passed across coordination, experimental preferences and earlier sibling question behavior. The browser scenario used real disposable Git worktrees, CLI sockets and SQLite. An injected write failure surfaced Retry notices. Retrying after removal of the failure delivered one notice per participant. Two claims escalated in the thread and Decision Inbox. The user selected an owner and both CLI inboxes reported that choice. A subsequent clean scan verified resolution.

## Integration checks

**Settings** uses a server-wide default of Off. Disabling prediction clears coordination in the draft and store. The database also enforces this dependency. Turning coordination off suppresses the notices without destroying the records.

**Command palette (⌘K)** focuses the preference through the existing registry. The browser verified direct focus with prediction on. Code inspection confirmed focus falls back to the prerequisite when off. Show possible conflicts still uses the inspector's comparison action. Neither shortcut grants ownership.

## Findings

No required changes. Workspace authentication binds each vote to its caller. The store rejects nonparticipants and conflicting retries. The web mutation requires an active dispute and one of the two thread IDs. Both approval and resolution remain separate from provider scheduling, Git edits, publication and merge permissions.

## Recheck and residual risks

Verified the final digest and reran the Chrome coordination scenario on `09a001f6`. The updated confirmation and focus assertions passed. The presentation changes preserve authorization, transaction and delivery boundaries. Live provider access to local sockets and long-running agent behavior remain unverified. The approved workflow depends on agents checking their inboxes. A changed base or line starts a distinct notice under the documented identity rule.
