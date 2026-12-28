# Agent integrations

Start with the [simulated quick start](../README.md#quick-start). Before enabling live clients, read the [security policy](../SECURITY.md).

## Environment

If your CLI relies on a shell variable for authentication or configuration, explicitly allow its name in [Settings → Agents](settings.md#agent-environment-variables). Both providers share the rules. Prefer a narrow name over an entire credential family.

## Agent sessions

On a new thread, Spindle checks for executable `codex` and `claude` files in absolute directories on the server PATH and in `~/.local/bin`. Only a confirmed absence of both shows setup guidance. Open **Settings → Agents** to see installation status. Install either CLI on the server, sign in there, then choose **Check again**. Restart the server if you changed its PATH. Select a default explicitly or keep using **Simulated**. If loading models fails, fix the CLI or connection and choose **Retry** without retyping the draft.

The composer starts on **Simulated**. Choose Codex or Claude Code before sending to use an installed, signed-in CLI. The browser remembers this choice for future threads. Sending to a live agent uses that provider account and may consume quota. Choose **Client default** or a model from the installed client. The model list comes from Codex app-server or Claude Code initialization, without sending a prompt. **Simulated** uses the local Fixture and requires no provider access.

Spindle checks availability again before creating a thread. If a model disappears, retry or choose another model. Your draft stays editable. Explicit choices stay with the draft in this tab through reloads and changes to the browser default. Sending or canceling clears the draft selection. Each thread keeps the client and resolved model reported at initialization. The inspector shows the resolved model. Siblings initially use the task’s first client and can override it independently.

## Claude Code permission modes

Claude Code handles authentication on the server. New Claude threads start with **Auto** selected. Use **Mode** beside Model to choose Auto, Manual, Accept edits, Plan or Don’t ask. The info button explains each choice. Spindle verifies the requested mode before sending a prompt. If Auto is unavailable during creation, choose a different mode without losing the draft. See [Claude’s permission modes](https://code.claude.com/docs/en/permission-modes).

Use the composer or **⌘K → Change Claude mode** to switch during a reply or between turns. A confirmed switch applies to subsequent tool decisions. It cannot undo work already started. On rejection the saved mode stays selected and you can retry. If the CLI stops acknowledging the change, Spindle closes that process to prevent work under an unknown mode. Inspect any partial work before resending.

The mode belongs to the thread and survives restart. Forks inherit it. Existing Claude threads from before this feature start on Manual to avoid expanding permissions. Use [Claude modes to ignore](settings.md#claude-modes-to-ignore) to filter the picker and Shift+Tab in this browser. This preference does not restrict which modes Claude can run. Spindle does not answer interactive CLI permission prompts or offer Bypass permissions.

## Automatic titles

Leave **Task** above the composer blank to use the first thread’s generated title as the task name, or type a name to keep it. Search by name and choose a task to add a sibling. **Add thread to this task** preselects it. Selecting a settled task reopens it only when you send. The inspector shows the task and **Thread actions…** lets you rename either title, including while work is running.

If an automatically generated task name is taken, Spindle uses the first available suffix starting at `(2)`. The check includes settled tasks and ignores case and surrounding spaces. Typed task names and renames must be unique. Automatic fallback excerpts follow the same numbering rule. On upgrade, the oldest task keeps a duplicate name and later duplicates get the first available suffix. Renaming either title leaves the other unchanged. A sibling gets its own title and keeps the existing task name.

The opening message also goes to a separate short-lived request with the same client. Codex uses `gpt-5.4-mini` and Claude Code uses `haiku`. This can consume additional provider usage. Simulated mode uses the first few words offline. The server starts the turn immediately and retains a short excerpt if the title request fails, times out after 45 seconds or is interrupted by shutdown. A restart never resubmits the naming request.

## Session recovery

The server starts agents in separate directories under `$SPINDLE_HOME/w` and preserves legacy workspace paths. A working directory alone does not enforce filesystem confinement. Use simulated conversations and disposable repositories until the [provider checks](release-checklist.md) pass. Codex 0.178.0 on the development Mac can reach the thread socket with the [scoped macOS profile](release-checklist.md#macos-socket-recheck). Other machines and live Claude sessions still need verification.

Spindle tries the saved provider ID first. If the provider reports a missing session, Spindle restores up to 48,000 characters of previous context from SQLite alongside the current prompt. If a turn may already have reached a provider, Spindle checks for a completed Codex reply. When it cannot establish the outcome, it pauses instead of sending a duplicate request. Check the saved activity and use **Review last prompt** to put the message back in an empty composer. Only Send submits it.

The normal suite uses simulated subprocesses. To exercise real provider recovery with three synthetic prompts, run `SPINDLE_LIVE=codex yarn vitest run packages/turn-runner` or set `SPINDLE_LIVE=claude`. The test removes its temporary workspace and database. Provider history may remain.

## Attachments

Use **Attach** in a new or existing thread. Choose up to eight nonempty files per message, each up to 8 MiB. PNG, JPEG, GIF and WebP files show thumbnails. Remove any unwanted file with its × button. A failed upload keeps the draft intact. Retry that file or remove it before sending the message.

Uploads use authenticated binary requests and random single-use IDs. An existing thread can consume only its own staged IDs. New-thread uploads can be consumed only on creation. The in-memory staging pool holds at most 128 files and 64 MiB, expires entries after 30 minutes and clears on restart. Leaving the conversation discards the draft. Sending commits the bytes and message metadata together. Only the matching thread and file ID can retrieve a sent file through the authenticated API.

Agents receive a JSON list of original names and generated relative paths. The workspace bridge rebuilds the private .spindle directory on startup. An interrupted turn materializes its files again from SQLite. Files from completed turns remain in history, and their workspace copies last until workspace cleanup or server restart. Forks omit attachments. Task deletion purges the bytes. As elsewhere in Spindle, thread scoping does not sandbox another process running as the same OS user.

## Agent reply streaming

Open an activity group to inspect intermediate messages, tool calls and their results. After completion the final answer stays visible. Use the [conversation design](architecture.md#conversation-and-composer) for the layout and [history settings](settings.md#history) for retention.



Select **Simulated** and send any normal prompt to see the timed sequence. Open the activity while it runs, then open a call to inspect its result. Send `Simulate interrupted reply` to exercise a failed tool, partial reply and recovery action. The simulation runs locally and uses no provider credentials.
