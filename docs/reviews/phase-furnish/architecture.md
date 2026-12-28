# Repository furnishing and CLI help

- Reviewer — Codex, independent software architecture review
- Date — 2026-12-28
- Base — `df86c04`. Candidate — `1b4d41bc`. Final reviewed snapshot — `fb98780f`
- Build — local macOS working tree, workspace-cli, workspace-bridge, agent-codex and agent-claude
- Verdict — Passed

## Scope and evidence

Compared the approved internal walkthrough with both providers’ fresh and resumed sessions. In `agent-codex/index.ts`, start and resume share developer instructions. In `agent-claude/index.ts`, each attempt awaits instructions before checking cancellation and launching with the appended system prompt. Both consume the same promise from `workspace-cli/index.ts`.

The server runs its bundled client using the Node executable, an absolute path and an empty environment. Help requires no socket or workspace key. Only static reference text is shared. Failed, timed-out or empty help falls back to the explicit repository and publication rules. The provider tests use simulated executables. The CLI test compares against actual help and exercises a failed child launch.

I ran `yarn boundaries` and `yarn vitest run packages/{workspace-cli,workspace-bridge,agent-claude,agent-codex}`. Boundaries passed and 26 tests passed. The opt-in Codex socket probe was skipped. The bridge tests exercised repeated furnishing with local edits, shared branch operations and denied socket recovery.

## Integration checks

- **Settings** — No new preference is needed. The bridge continues to resolve repositories through the catalog using saved trusted owners. The cache contains no owner or task data.
- **Command palette (⌘K)** — Automatic provider instructions add no user action, permission or confirmation. The existing inspector handles missing checkouts on socket denial. No palette changes are warranted.

## Findings

No actionable findings. The new adapter exposes the client path and instruction loader to three declared consumers with no browser dependency or cycle. Comparing the moved client against the base showed only help changes. Repository registration, local publication, GitHub authorization and storage continue through existing boundaries.

## Recheck and residual risks

Rechecked the shortened task repository description in the final CLI output and reran both workspace-cli tests successfully. A failed capture leaves the static guidance in place until process restart. Provider fixtures establish delivery of the guidance. Live model compliance remains unmeasured and shell commands remain under native provider permissions.
