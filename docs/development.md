# Development and local workflows

Follow the [contributor setup](../CONTRIBUTING.md) to install dependencies and enable commit checks. See [testing](testing.md) for verification and [package boundaries](package-boundaries.md) for the workspace map.

## Local repositories and siblings

In **Settings → GitHub**, add a trusted personal account or organization by login and choose **Save changes**. The list lives in SQLite and applies immediately to all tasks. A unique match may be cloned automatically. Removing trust keeps registered clones. On first initialization only, Spindle imports valid comma-separated names from `SPINDLE_ORGS`. Subsequent launches use SQLite even after you remove the last name. With no owners configured, discovery is local only. To try a local fixture, place a trusted bare clone at `$SPINDLE_HOME/repositories/acme/api.git` while the server is stopped. Use lowercase owner and repository names. The default home is `~/.spindle`.

1. Send a first message using **Simulated**. In the inspector, choose **Add repository** and enter `acme/api`. Repeat for other repositories. Select **Inspector** first on narrow screens.
2. Choose **Add thread to this task** and enter its first message. The new thread defaults to the first thread’s client unless you choose another. It receives a fresh workspace without sibling transcripts. Task repositories are listed separately. Furnish the repositories the sibling needs, using the same shared branch as the original.
3. For a local shell test inside a disposable workspace, add the workspace tools to that shell's PATH. The server already does this for agent subprocesses.

```sh
export PATH="$PWD/.spindle:$PATH"
spindle task show --json
spindle repo list
spindle repo furnish acme/api
cd acme--api
git remote -v
```

After committing, use `git push spindle HEAD` to publish locally. For a stale push, fetch with `git fetch spindle`, inspect the changes, and rebase onto the corresponding `spindle/<branch>` before retrying. No automatic setup scripts, rebase or GitHub push run. Treat hardlinked Git objects as immutable. See the [release checks](release-checklist.md).

## Finding threads and prompts

Siblings share a colored task monogram. Hover over a thread status or focus the row for an explanation. **Working 8m** measures time in the Working group across turns, reconnects and restarts. Transcript timings measure individual turns.

In a thread with at least two visible prompts, hover over the short marks on the left. They run from oldest to newest. Darker marks in light mode and brighter ones in dark mode show which turns are on screen. The preview shows the prompt and an excerpt from the reply. Click to jump, or use the chevrons just above and below the marks to step through turns.

Focus the timeline and press ↑ or ↓ to preview another prompt. Home and End preview the first and last. Enter or Space jumps. Escape dismisses the preview. In a long thread, neighboring prompts can share a mark. Keyboard navigation and the picker still reach every prompt.

Open **Commands → Jump to prompt** (⌘K or Ctrl+K by default), type part of a prompt and press Enter. On small screens and touch devices use the prompt count above the transcript. The picker searches only the current thread and lists prompts in chronological order. Escape closes it without moving the transcript.

## Sibling messages

From the sending workspace, run `spindle thread list` and copy a sibling’s ID. Send a short update with `spindle thread message THREAD_ID "Use orderId for the confirmation link."` The server returns a message ID once saved. If the recipient is unavailable, list the current task’s threads again and choose a different ID.

The recipient can run `spindle thread inbox` during work to read saved messages in order. The conversation shows each update with a link to the sending thread. Use Back to return. Messages are plain text up to 1,000 UTF-16 code units. They neither start a turn nor interrupt one. Agents must check the inbox to act on an update. Reconnecting replays saved history. Repeating the send command creates another message.

## Assignments

Save a task document first. From the planner workspace, run the following with its current version.

```sh
spindle assignment propose '{"key":"billing-1","plan":"plan.md","version":1,"jobs":[{"title":"Filter invoices","brief":"Add a date filter"},{"title":"CSV export","brief":"Check the export requirements","newTask":"Invoice exports"}]}'
spindle assignment status
```

Use **Sibling threads** in the composer to manage this task. Automatic approval only applies to same-task work. Review destinations, document grants and planner notifications before allowing a cross-task batch. Reuse a proposal key only for an exact retry. Choose a fresh key after a plan change.

Workers can run `spindle assignment shared` and `spindle assignment read SOURCE_TASK NAME`. For a restricted reference use `spindle assignment request SOURCE_TASK NAME "Reason"` and finish the turn. Approve a copy or live task access in the requesting conversation. Inspect **Document access** in the owning task to manage visibility and grants.

Use `spindle assignment progress "Update"`, `spindle assignment block "Reason"` or `spindle assignment complete "Result and evidence"`. Finish the turn to release the slot. The planner can accept the report or request changes. See `spindle --help` for available commands.

## Shared task documents

Use the workspace CLI to share plans, research and checklists across sibling threads at any point. The server keeps the latest version until the task is deleted. Attaching a repository leaves documents untouched. Keep optional local files in the workspace root outside checkouts.

```sh
spindle docs list
spindle docs write plan.md --create < draft.md
spindle docs read plan.md --version-out plan.version > local-plan.md
# Edit local-plan.md, then publish against the version you read.
spindle docs write plan.md --if-version "$(cat plan.version)" < local-plan.md
```

A successful read follows that document for this thread. Listing, writing and failed reads do not subscribe. When another thread publishes a newer version, the agent receives a notice on its next turn. Work in progress continues uninterrupted. Read again to refresh your local copy.

If another writer wins, the CLI exits 1 with a diagnostic on stderr. The input file stays intact. For piped input, a rejected write from the server saves a private draft in the workspace root and reports its path. Use a file for durable recovery across interruptions. Read into **different files** because shell redirection truncates its target before the command runs.

```sh
spindle docs read plan.md --version-out latest.version > latest.md
# Reconcile latest.md and your draft in merged.md.
spindle docs write plan.md --if-version "$(cat latest.version)" < merged.md
```

Names are case-sensitive and start with a letter or digit. Use up to 128 letters, digits, spaces, dots, underscores or hyphens without trailing spaces. Bodies accept up to 1 MiB of UTF-8 text without NUL bytes. Reads preserve whitespace and final newlines.

## Thread lifecycle and review

Use **Thread actions…** in the inspector to rename, snooze, fork or settle a thread. A fork copies the transcript into a new session in the same task. Choose the full workspace, committed files only, or an empty workspace. With siblings, use the sidebar switch to group by task or thread. Option–Down on macOS or Alt–Down moves to the next waiting conversation.

**Review changes** opens a repository and file list. Choose Unpushed, Uncommitted, All changes or Last turn. Pick a line in Stacked or Side by side mode to send a note immediately or save drafts for one review. Drafts last only while the review stays open. If a revision changes, copy the notes, clear the drafts, refresh and reselect the lines. **Open in VS Code** requires the `code` launcher on the server PATH.

Close external writers before settling. Read the loss list carefully. **Discard changes and settle** permanently removes unpublished work, including ignored files. Cancel leaves the workspace intact. Reading settled history leaves the workspace closed. **Reopen thread** restores the recorded commits and offers **Rebase** if the shared branch has moved. See [recovery limits](#operating-limits).

## Repository storage

Spindle uses `git clone --local` to provision repositories on demand from a central store of bare clones into each thread’s workspace. Each clone has its own working tree, index, and refs. Git can hardlink object files on the same filesystem to save space, so threads must treat shared object files as immutable.

## Operating limits

- SQLite and filesystem operations have separate durability boundaries. If a crash leaves a checkout in the workspace, `retired-<thread>` or `previous-<thread>`, preserve it and inspect both copies before manual recovery. External editors cannot be locked by the server. Stop other writers before settlement.
- Inspection reads the checkout and Git metadata synchronously. Large repositories, generated trees and unusually large patches can be slow or exceed command limits. These tests establish behavior on small fixtures only. Forked checkouts rebuild Git configuration and do not inherit custom hooks or configuration. Unsupported linked layouts fail closed.
