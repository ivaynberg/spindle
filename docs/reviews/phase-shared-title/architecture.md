# Shared title architecture review

- Reviewer — Independent software architecture agent, 2026-12-27
- Base — `71d7d85`. Candidate — `f5ad4fc8`. Final diff — `d8b7b11f`, including [the confirmed walkthrough](../../thread-delivery.html).
- Build — Local macOS checkout, Node 26, Yarn 4, SQLite. Reviewed automatic-titles, api-server, conversation-store and the browser tests.
- Verdict — Passed

## Scope and evidence

I traced a first send through draft deduplication and workspace activation in `packages/api-server/index.ts`, then through the isolated request in `packages/automatic-titles/index.ts`. The private adapter now returns a validated string. The store owns the decision to apply it to either or both records. No browser API, manifest, permission, migration, execution queue or GitHub operation changed. The existing provider environment, separate temporary directory, tool restrictions, timeout and cleanup remain in place. The full workspace boundary check passed.

In `packages/conversation-store/index.ts`, creation sets title_source only for an unnamed new task. A sibling cannot become the owner. The immediate transaction applies the thread edit guard and task ownership guard independently, checks unarchived names including settled tasks, and assigns the badge. A manual edit revokes the corresponding guard. When parsing fails, the API passes an absent title, preserving excerpts and assigning the fallback badge. Shutdown suppresses late writes. Startup leaves existing titles in place.

I ran the automatic-titles, store index, badge and server poll tests. All 39 passed, covering simulated provider replies, malformed output, environment filtering, duplicate names, sibling creation, manual edits, restart, and monitoring replay. The browser tests cover settlement into the overview and selecting the transcript by its identifier. I inspected these tests and the relevant routes without running a separate browser session.

## Integration checks

- **Settings** — One generated value is the default for unnamed tasks. The existing explicit naming field handles exceptions. No new preference scope or persistence is needed. Provider environment and polling settings remain independent.
- **Command palette (⌘K)** — `apps/web/palette.tsx` uses separate task and thread identifiers, destination details and navigation handlers. Matching names preserve both routes. Navigation does not grant merge authority, start an agent or skip settlement confirmation.

## Findings

No architectural defects found. The private adapter and store exports changed together with their callers. The package graph and server boundary are unchanged. The implementation matches the automatic, explicit and suffix examples in the walkthrough.

## Recheck and residual risks

I rechecked the disposable demo and browser test changes on `d8b7b11f`. Standalone delivery now uses the same local GitHub CLI fixture as the sibling case. Both tests exercise saved history, Retry focus and restored Refresh availability using an offline marker in the disposable home. The production boundary is unchanged. Live provider quality and GitHub integrations were outside this isolated review. The accepted independent edit behavior can produce divergent names after a manual edit. Passed on `d8b7b11f`.
