# Contributing to Spindle

Start with a small, reproducible problem. For bugs, include the commit, operating system, Node and Yarn versions, expected behavior, and the shortest steps that reproduce it. Prefer **Simulated** and sample repositories. For sensitive reports, follow the [security policy](SECURITY.md).

Please follow the [community code of conduct](CODE_OF_CONDUCT.md) in issues, reviews and discussions.

## Set up a clone

Use Git, Node.js 24, Yarn 4.19.0 and Google Chrome. Run these commands from the root of each clone.

```sh
yarn install --immutable
yarn hooks:install
yarn dev
```

The development server opens a private launch link. Press Enter in the terminal to rebuild and reopen, or Ctrl+C to quit. To keep development data separate, use `SPINDLE_HOME="$(mktemp -d)" yarn dev`. The directory remains after shutdown.

## Plan a change

Read the [development instructions](AGENTS.md) and [architecture](docs/architecture.md). For a feature, follow the [feature workflow](AGENTS.md#phase-workflow). Explain the goal, completion criteria, and the effects on Settings and the command palette. Get the interactive walkthrough confirmed before implementing the feature or its tests.

Keep applications thin. Put behavior and its tests in the workspace that owns it. Use [declared package exports](docs/package-boundaries.md), keep dependencies acyclic, and keep server APIs out of browser packages.

## Verify locally

| Command | What it checks |
| --- | --- |
| `yarn vitest run packages/settings` | One workspace. Substitute the package you changed. |
| `yarn boundaries` | Workspace imports and dependency rules |
| `yarn typecheck` | TypeScript |
| `yarn check` | Formatting and lint without edits |
| `yarn test` | Unit and integration tests |
| `yarn smoke` | Production build and Playwright tests in Chrome |
| `yarn verify` | All checks in the [verification workflow](.github/workflows/verify.yml) |

Keep `SPINDLE_LIVE` and `SPINDLE_SOCKET_TEST` unset for ordinary checks. Live tests can send prompts through your provider account and incur charges. The default suite uses fixtures and temporary repositories. To reproduce the single-worker browser run on macOS, use `CI=true yarn verify`.

## Prepare a pull request

- Keep the diff focused. Add regression coverage for changed behavior and update the relevant documentation.
- Run `yarn verify`. The [commit hook](README.md#commit-checks) formats and checks staged files. Fix failures without bypassing it.
- Summarize the user impact, tests run, and anything still unverified. Use synthetic examples and omit credentials, private repository names, launch links, and local databases.
- For features, include the confirmed walkthrough and follow the [four specialist reviews](docs/reviews.md). Record outcomes in the [review ledger](docs/reviews.md#feature-review-ledger). Leave outstanding assessments pending.
