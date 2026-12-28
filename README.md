<img src="apps/web/public/icon.svg" width="64" height="64" alt="">

# Spindle

**Developer preview** · Spindle is a local web app for coordinating coding agents across Git repositories.

Suppose an API change also needs a client update. Start one task, give each part its own thread, and review each diff before delivery. Each thread has its own workspace. You can share commits locally before pushing to GitHub, send a sibling thread a note, and keep the rollout plan in a shared task document.

![Simulated CSV export task with two sibling threads and API and web worktrees](docs/images/preview.png)

*Example data in the running app.*

## Quick start

Use Git, Node.js 24 and Yarn 4.19.0. The preview is tested on macOS. From the project root, run these commands.

```sh
yarn install --immutable
yarn start
```

If you only have npm, substitute `npx --yes @yarnpkg/cli-dist@4.19.0` for `yarn` in both commands. Contributors should also [enable the commit hook](#commit-checks).

1. Open the one-time link printed in the terminal. Keep it private.
2. Select **Simulated**, leave **Repositories** empty and send “Plan an API change”. You'll see a fixed reply stream into a new thread. This exercise needs no provider account or GitHub sign-in.
3. Choose **Add thread to this task** and send “Update the client”. Both threads now belong to the same task. Switch between them in the sidebar.

Press Ctrl+C to stop. Run `yarn start` again and open the new link to return to your saved tasks.

**Before using a live agent**, read the [security policy](SECURITY.md). Separate workspaces do not confine filesystem access. Start with disposable repositories. Codex and Claude Code use your signed-in CLI accounts and may incur charges. GitHub operations use the GitHub CLI (`gh`) on the server.

## Compatibility

| Environment | Preview coverage |
| --- | --- |
| macOS, Node 24, Yarn 4 and Chrome | Local development and automated browser checks |
| Simulated | Local fixture, no account or real code changes |
| Codex | Installed and signed-in CLI required. Limited macOS checks. Target-machine verification pending. |
| Claude Code | Installed and signed-in CLI required. Live verification pending. |
| GitHub | Requires Git and authenticated `gh`. Automated delivery tests use disposable fixtures. |
| Other platforms and browsers | Unverified |

**Choosing a live client can change the default for future threads.** The opening message also goes to a separate title request. Check the client and permission mode before sending. If the Inspector says Ready but the composer reports an error, follow the composer and check **Settings → Agents**.

See the [unreleased preview notes](CHANGELOG.md) for scope and limitations.

Configure [agent environment variables](docs/settings.md#agent-environment-variables) in **Settings → Agents**. New processes inherit a minimal environment by default. Add exact names or wildcard patterns if your CLI needs more.

## Guides

- [Agents](docs/agent-integrations.md) covers Codex, Claude Code, attachments, titles and recovery.
- [Local workflows](docs/development.md) shows how to share commits, documents and assignments between threads.
- [GitHub integration](docs/github-integration.md) explains repository discovery, publishing and delivery.
- Open [Settings](docs/settings.md) with ⌘, or Ctrl+, and the command palette with ⌘K or Ctrl+K.
- [Contribute](CONTRIBUTING.md), [run tests](docs/testing.md), or explore the [architecture](docs/architecture.md) and [roadmap](docs/roadmap.md).
- Check the [security model](docs/security-model.md) and [release checklist](docs/release-checklist.md) before evaluating live workflows.

## Run the local preview

For development, run `yarn dev`. It runs `yarn start` and opens the one-time launch link in your default browser. Press Enter in the terminal to stop the server, rebuild and open a fresh link. Press Ctrl+C to quit.

### Running in a standalone window

Open the loopback launch link in Safari or Chrome. Use Safari’s **File → Add to Dock** or Chrome’s **Cast, save, and share → Install page as app**. Closing the window leaves the server and agents running. Reopen Spindle and select the thread in the sidebar to see its history.

If the server stops, run `spindle serve` (or `yarn spindle serve` from the checkout) and choose **Retry**. Sign in with the fresh, one-time terminal link. Paste it directly into **Launch link** in the app, or open it in another tab of the same browser profile. An installed app with separate storage needs its own unused link. The disconnected launch screen requires a previous online visit in that profile and service-worker support.

After a rebuild, choose **Reload** when ready or **Later** to keep working. The message draft stays in this tab’s session storage across reloads. Finish other edits and send or remove attachments first. Closing the window can discard an unsent draft.

Data lives in `~/.spindle/spindle.sqlite`. Set `SPINDLE_HOME` for a separate data directory or `SPINDLE_PORT` to override port 4321. Run `yarn verify` for package boundaries, type checks, Biome, Vitest and the Playwright smoke test using installed Chrome and temporary data.

## Commit checks

Run these commands once per clone with Yarn 4.

```sh
yarn install --immutable
yarn hooks:install
```

Before each commit, lint-staged runs Biome on staged JavaScript, TypeScript, JSON, JSONC, CSS and HTML. It stages formatting fixes and blocks the commit on errors or warnings. Unstaged edits stay out of the commit. Keep walkthroughs in `walkthroughs/` and detailed review evidence in `docs/reviews/`. Git ignores both directories and HTML files under `docs/`. Commit review outcomes in the [feature ledger](docs/reviews.md#feature-review-ledger).

Run `yarn check` to check all covered files without editing them.

## Project background

Spindle was created in [T3 Code](https://t3.codes).

## License

Spindle is licensed under the [Apache License, Version 2.0](LICENSE). The button adapted from shadcn/ui retains its [MIT license](packages/ui-primitives/LICENSE.md).

The [third-party notices](THIRD_PARTY_NOTICES.md) cover icons and code included in the repository.
