# Repository furnishing and CLI reference

- Independent code complexity reviewer, 2026-12-28
- Base `df86c04`, candidate `1b4d41bc`, final working snapshot `fb98780f`
- Local macOS build, agent-codex, agent-claude, workspace-cli and workspace-bridge
- Verdict — Passed

## Scope and evidence

Compared both provider launches and missing-session recovery against the confirmed walkthrough. Previously each adapter maintained its own prompt. Now Codex passes the same resolved instructions into resume and start. Claude checks cancellation after awaiting the instructions and uses them on each attempt. Both share one in-flight promise, including the bounded failure path. The two exports supply the bundled client path to the installer and instructions to providers. This adds one direct dependency per consumer without adding provider-specific recovery branches.

Ran `node packages/workspace-cli/client.cjs --help` and `yarn vitest run packages/{workspace-cli,agent-claude,agent-codex,workspace-bridge}` on the final snapshot. Eight files passed, with 26 passing tests and one skip. Coverage included full help, failed capture, provider fixtures, existing checkout preservation and Git operations.

## Integration checks

- **Settings** — Existing trusted owner resolution stays in the catalog. No new preference, duplicated default or trust check appears in prompt generation.
- **Command palette (⌘K)** — Automatic launch instructions require no action registration, shortcut or availability checks. Denied socket guidance directs users to the existing inspector.

## Findings

No changes requested. Checked the shared text for reuse, ambiguous names, furnishing, Git scope and denied socket recovery. These rules remain available independently of help capture. Both providers exercise their own wire format without duplicating the capture implementation.

## Recheck and residual risks

Verified the shorter task repository description in final help. Capture failure leaves the reference unavailable until restart by design. Provider fixtures establish instruction delivery. Live model adherence and optional live Codex IPC were outside this review. Passed.
