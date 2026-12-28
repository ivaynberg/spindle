# Workspace CLI guidance — UX review

Independent UX reviewer · 2026-12-28 · Base `df86c04` · Candidate `1b4d41bc` · Final diff `fb98780f` · **Passed**

## Scope and evidence

On macOS with Node 26.15, I ran the bundled client with `--help` and ran Vitest for workspace-cli, workspace-bridge, repo-catalog, agent-codex and agent-claude. Across nine files, 31 tests passed. The optional Codex socket profile test was skipped. The bridge sandbox denial test ran.

The first lines distinguish this thread’s checkouts from repositories in the whole task. The provider fixtures checked the reference on startup and resume. The failure test retained the explicit commands when help was unavailable. The catalog exercised ambiguous discovery, and the bridge furnished repeatedly with a draft intact, then exercised competing pushes and recovery. These match the approved walkthrough.

## Integration checks

- **Settings** — Existing owner trust governs discovery. Automatic instructions need no new preference. The catalog tests covered removing trust and the implementation run passed the Settings persistence scenario.
- **Command palette (⌘K)** — The reference arrives automatically. No keyboard action or focus change is required. The denial message names the existing inspector disclosure exactly. I checked its labeled Repository field and Furnish checkout action in the source and reviewed the passing two-repository browser test result.

## Findings

No UX changes requested. The recovery path gives a concrete next action without prompting users to inspect credentials, and the rule allows branch changes within an existing checkout.

## Recheck and residual risks

Passed on `fb98780f`. I reran help and confirmed that “List this task’s repositories” includes the current thread, matching the bridge’s task-wide lookup. No new screens or focus transitions. I did not independently test assistive technology, browser themes or live provider compliance. Fixtures verify what agents receive. They cannot guarantee what a model will choose to run.
