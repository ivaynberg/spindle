# Testing Spindle

Use [Node 24, Yarn 4 and Chrome](../CONTRIBUTING.md#set-up-a-clone). Run commands from the repository root. Leave `SPINDLE_LIVE` and `SPINDLE_SOCKET_TEST` unset for normal development. The suite uses scripted agents, temporary repositories and disposable GitHub fixtures.

## Full verification

```sh
yarn install --immutable
CI=true yarn verify
```

This matches the [verification workflow](../.github/workflows/verify.yml) on macOS. It checks workspace boundaries, types and Biome, runs Vitest, builds the web app and runs Playwright with one worker. Without CI, Playwright can run files in parallel. Avoid concurrent suites on the same machine because fixtures use local ports.

## Focused checks

Use `yarn vitest run packages/settings` for a single workspace. For browser checks, build first with `yarn build`. Run `yarn playwright test e2e/first-run.spec.ts` or substitute one or more files from the [test directory](../e2e).

| Workflow | Playwright files | Check |
| --- | --- | --- |
| Getting started | first-run, conversation | No clients, unavailable model, restart, draft recovery and thread selection |
| Sibling work | assignments, attachments, references, conversation | Reject stale plans, retry uploads, check task scope and resume waiting threads |
| Publishing | unpushed, push, pulls | Reject stale reviews, preserve drafts and recover an uncertain transfer without replay |
| Delivery | plan, eligibility, manual-merge, automatic-merge, recovery-closed, delivery | Recheck heads and approvals, stop on failure, resume without repeating a merge |
| Attention | notifications, signals, palette, timeline | Verify keyboard focus, navigation, alerts and notification preferences |
| Data lifecycle | history, retention, archive, deletion | Verify search, expiration, restore and interrupted cleanup |

Each file uses the suffix `.spec.ts`. For a focused recovery check, run `yarn vitest run packages/thread-lifecycle/index.test.ts -t "interrupted deletion"`. For visual changes, exercise both themes, narrow widths, keyboard navigation, errors and retry. Use the [specialist scenarios](reviews.md#feature-specific-scenarios) for detailed expectations.

## Live checks

Use disposable data and repositories. The [agent guide](agent-integrations.md#session-recovery) explains paid provider tests. The [release checklist](release-checklist.md) covers the macOS socket probe, confinement and the live end-to-end scenario. Fixture results cannot certify those checks. Do not push or merge on GitHub without explicit authorization.

## Provider environment

For each new provider launch path, pass the current server policy and add a fixture check that a selected name arrives and an unselected one stays absent. A missing policy source falls back to minimum access. Use synthetic values and assert on presence or equality without logging the environment.

Run `yarn build && yarn playwright test e2e/environment.spec.ts` to check Settings, keyboard navigation, validation, failed saves, consent, reset and both fixture clients. The tests cover discovery, naming and conversation launches. Run `yarn vitest run packages/settings/environment.test.ts packages/conversation-store/environment.test.ts packages/agent-process packages/automatic-titles` for parsing, revision checks, persistence, unrestricted access and short requests.
