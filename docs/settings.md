# Settings for Spindle

The [Settings dialog](../apps/web/settings.tsx) manages browser preferences, trusted owners and parallel work. See the [architecture](architecture.md) for the underlying permissions.

## Dialog contract

Open Settings from the sidebar footer or ⌘, (Ctrl+, elsewhere). Start on General. Use a modal with section navigation, a scrollable content area and persistent actions. On small screens use a section picker. Keep focus inside the dialog, indicate selection without relying on color, and return focus to the opener. Suspend workspace shortcuts while open.

Edits form one draft across sections. Preview theme immediately. **Reset section** stages only that section’s factory values. **Save changes** commits all changed fields and closes. Disable it when unchanged. Cancel, Escape and close discard the draft and reverse the preview. A failed save keeps the draft open with an inline explanation and retry. Opening or dismissing must preserve composer text, review drafts, scroll, thread selection and running work.

## Experimental

In **Settings → Experimental**, choose **On** or **Off** independently for **Decision Inbox** and **Conflict Prediction**. Both default to **Off**. Decision Inbox adds a sidebar count and **Open Decision Inbox** in the command palette. Select a suggested answer or write a custom reply, then choose **Send answer**. Open **Answered** to review replies. Use **Review in thread** or **Review delivery** for actions that require existing confirmation screens.

Turning the inbox off hides the list and stops new structured requests. Existing questions remain answerable in the original thread.

### Conflict Prediction

Turn on **Conflict Prediction** to compare active worktrees while viewing a thread. The inspector shows the scan status. Select it or use **Show possible conflicts** in ⌘K to compare changes or open a thread. The initial layout follows the Review layout preference. Switching layouts here is temporary. Narrow screens stack the changes.

The selected task is checked on entry and every 30 seconds while the tab is visible. **Refresh** checks immediately. An incomplete scan can still show results for other files. Retry once the worktrees are available and stable. Turning the preference off stops new scans and hides the results. A scan already in progress can finish.

These are warnings about overlapping lines. Separate edits can still interact. Prediction alone never sends notices.

### Automatic Conflict Coordination

Enable **Conflict Prediction**, then **Automatic Conflict Coordination** and save. Coordination defaults to **Off**. Turning off prediction also switches off coordination. Both preferences apply to the server. Search ⌘K for **Automatic Conflict Coordination** to focus it. When prediction is off, this shortcut focuses the prerequisite.

Use **Show possible conflicts** in ⌘K or open the inspector warning to check delivery. Each overlap creates a shared notice in the two affected threads. **Retry notices** repeats the scan after a failed write. Agents see notices when they check their thread inbox. No turn starts automatically, so idle agents may not respond until they resume.

If agents propose different owners, select a thread in **Decision Inbox** or either affected conversation, then **Send decision to both**. The same choice appears in both threads. Ownership does not authorize edits or merges. A subsequent complete scan must verify that the overlap is gone. Turning off coordination hides notices and stops new ones. Existing records are retained.

**Save changes** applies the choices to all browsers connected to this server and retains them across restarts. **Reset section** stages both flags as Off. If another browser saves first, use **Reload experimental settings** to discard the outdated flag draft, then reapply your changes.

Search the command palette (⌘K or Ctrl+K by default) for either feature name to focus its selector without changing the value.

## Claude modes to ignore

In **Settings → Agents**, check the modes to hide from the Claude Code picker and Shift+Tab, then save. Search ⌘K for **Claude modes to ignore** to focus the first checkbox. **Change Claude mode** focuses the filtered picker. The preview lists the modes you can switch to. Leave at least one unchecked. Clear a checkbox and save to restore that mode.

The browser preference `ignoredClaudeModes` defaults to an empty list. It stores identifiers in schema order, separated by commas. New modes appear by default. Other tabs on this origin pick up saved changes. Saving never changes a thread’s permissions. The current mode stays visible until you switch away, including Auto on a fresh draft and an inherited mode on a fork. With only one choice in the picker, Shift+Tab moves focus backward.

## Idle context compaction

**Settings → Agents → Idle context compaction** applies to every thread on this server. It defaults to **Off** because native compaction can consume provider quota. Choose **On** and save to let Spindle compact supported sessions after 15 idle minutes when reported context usage reaches 80%. Turn it off to prevent new idle requests. An operation already running can finish.

Search ⌘K for **Idle context compaction** to focus the setting. **Compact now** runs the current thread’s native `/compact` command independently of the policy. It requires a supported, available session. A saved text draft stays in the composer.

A prompt sent before dispatch takes priority. During compaction, plain text can queue for the next turn. Original messages remain readable. If compaction fails, check the queue before retrying. A server restart may require verifying the interrupted operation before continuing.

## Sidebar pins

The grouping preference applies to the attention groups. Both views share one pin order saved directly for the Spindle user. Resetting browser preferences leaves pins intact. Use the configured palette shortcut or Commands to pin or unpin the selected task overview or thread.

## Preferences for this build

Bold values are factory defaults. Existing rows identify settings inherited from earlier builds. All rows in the following table apply to this browser profile and origin. Keep the quick controls available in their existing locations.

| Section / key | Values | Current behavior and proposed effect |
| --- | --- | --- |
| General · `theme` | **Light**, Dark, System | Existing [theme switch](../apps/web/index.tsx). System tracks OS changes while selected. The quick switch chooses an explicit light or dark value. |
| General · `grouping` | **By thread**, By task | Existing [sidebar switch](../apps/web/attention.tsx). Apply immediately on save, including when there are no siblings yet. Retain expansion states for each view. |
| General · `sendKey` | **Enter**, ⌘Enter (Ctrl+Enter elsewhere) | Configurable [composer](../apps/web/index.tsx) behavior. With the modifier selected, plain Enter inserts a line break. Shift+Enter always inserts a line break. Ignore IME composition. Keep the send button, offline and pending checks. |
| Agents · `agent` | **Simulated**, Codex, Claude Code | Existing [new-thread selector](../apps/web/index.tsx) also updates this default. Show a quota warning for live choices. Save never contacts a provider. Choose a model per thread or resolve the client default on initialization. Existing threads and forks keep their provider and model. Siblings default to the task’s original client and allow an explicit override. |
| Review · `comparison` | **Unpushed**, Uncommitted, All changes, Last turn | Configurable initial [comparison](../apps/web/review.tsx). Unpushed uses the intended GitHub target’s merge base before first push, then the last GitHub head. Mark cached comparisons stale. Show the existing empty or unavailable state for a missing baseline. Never silently substitute another comparison. |
| Review · `layout` | **Stacked**, Side by side | Configurable initial diff layout. Both review defaults take effect on the next review. In-review changes stay temporary and keep existing revision and comment safeguards. |
| Shortcuts · `stopTurn` | **Escape**, modified letter, Off | Stop only the selected running turn. Pickers, dialogs and input composition have priority. Clear disables the key, Reset restores Escape. The composer and Commands → Stop active turn remain available. |
| Shortcuts · `palette` | **⌘K** (Ctrl+K elsewhere), modified letter, Off | Focus the binding and press a modified letter to remap. Clear disables the key, Reset restores the default. Commands stays available in the sidebar. Avoid browser or OS shortcuts that the page cannot intercept. |
| Shortcuts · `nextWaiting` | **Option+↓** (Alt+↓), Option+J (Alt+J), Off | Alternatives to the [default shortcut](../apps/web/attention.tsx). Cycle delivery questions and waiting threads in sidebar order, wrapping once. Do nothing with none available. Ignore typing fields and open modals. |

Use the existing localStorage encodings for theme, grouping (`thread` / `task`) and agent (`fixture` / `codex` / `claude`, treating absent as simulated). Validate each value against its enum on read. Unknown values fall back independently. Share one preference store between the dialog and quick controls. Propagate saved changes to other tabs. Merge untouched fields and warn before overwriting a concurrent edit to the same field. Never reset unrelated storage.

## Agent environment variables

Open **Settings → Agents → Environment variables** or search for **Agent environment variables** in the command palette (⌘K or Ctrl+K by default). The command focuses the same field and never grants access on its own.

The list applies to both Codex and Claude Code for everyone using this server. On a new or upgraded database the list starts empty. The minimum passes `HOME`, `PATH`, `SHELL`, `LANG`, `LC_ALL`, `LC_CTYPE`, `TMPDIR`, `TEMP` and `TMP` when present. Session and discovery launches use absolute PATH entries and add Spindle’s tools.

| Rules | Extras passed from the server |
| --- | --- |
| Blank | None |
| `AWS_REGION, PROJECT_*` | The exact name and all names starting with `PROJECT_` |
| `*_TOKEN` | Every matching token, including `GITHUB_TOKEN` if set |
| `TEAM_*_URL` | Matching names with the specified prefix and suffix |
| `*` | Everything, including credentials, Git configuration and Spindle variables |

Use comma-separated names, up to 4,096 characters in total. Matching is case-sensitive against the entire name. Letters, digits, underscores and asterisks are accepted. A digit cannot come first. Each asterisk matches zero or more characters. Duplicate entries collapse. A standalone wildcard, including repeated asterisks, supersedes all other rules. Review the warning and check the acknowledgment to save full access.

The preview uses fictional names. Never paste values or assignments. Only rules and a revision are stored in SQLite. **Cancel** discards edits. **Reset section** also resets the default agent to Simulated. Save to apply. If saving fails, retry the retained draft. If someone else saved first, reload the rules and reapply your edits.

New provider processes read current rules at launch, including model discovery, automatic naming, PR drafts and delivery reviews. Existing processes retain their environment until replaced. Restart the server to pick up changed shell values. Spindle’s own Git operations and CLI sign-ins are separate from these rules.

## Notifications

Open Settings → Notifications or search for **Notification preferences** under All or Actions in Commands (⌘K by default). Each event has independent **In-app** (on) and **macOS** (off) switches for this browser profile and origin. Input requests include execution approvals, review pauses and delivery questions. Turning alerts off leaves the underlying requests, CI failures and PR comments visible.

Save an enabled macOS switch to request browser permission. If dismissed, reopen Notifications and choose Request permission. If denied, allow notifications for this site and check System Settings → Notifications for the browser. A browser grant cannot override a system block or Focus mode. Restoring permission affects new events only. Reset section restores the six defaults without changing OS permissions.

## Parallel work

Settings apply across browsers on this server. SQLite saves the following fields together with a revision check. Reload parallel work if another client changed it. A section reset stages the factory values without touching active tasks.

- **Create sibling threads** starts at **Ask me first**. Choose Never to block agent-created siblings or Automatically to allow them without confirmation, which may consume provider quota. Each new task copies the current setting. Use **Sibling threads** in the thread inspector to change just that task. Existing tasks, siblings and forks keep their task policy.
- **Question timeout** starts at **15 minutes** and accepts positive whole minutes. The server reads the preference when a question opens. Existing deadlines survive preference changes and restarts.
- **Provider slots** start at **20** per provider. Positive whole numbers only. Increasing capacity starts queued work and reducing it lets active turns finish.

If another tab edits a browser preference you changed, choose the saved value to resolve the conflict and retain other draft fields. You can then reapply your choice. Server edits commit before browser preferences. If storage fails, check which changes succeeded and retry the remaining edits.

## GitHub · Trusted owners

This list applies to all tasks and browsers connected to the same Spindle server. Its default is **empty**, which limits discovery to registered repositories.

- Enter a personal account or organization login and choose **Add** or press Enter. Trim and lowercase it. Accept 1–39 ASCII letters or digits with single internal hyphens. Reject duplicates, URLs and repository paths inline. Validate on the server as well. Adding a name does not contact GitHub.
- Explain automatic cloning before adding trust. Show the pending names alphabetically. **Remove** revokes future discovery, leaving registered repositories and workspaces intact. **Reset section** stages an empty list. Only **Save changes** applies edits.
- Persist in `spindle.sqlite` using `trusted_github_organizations(login TEXT PRIMARY KEY NOT NULL)`. Expose authenticated settings reads and writes to the PWA only. Keep trust out of browser storage and agent commands. Replace the list in a transaction conditional on the last read revision. Reject stale writes and offer reload. If offline, disable trust edits and never present an unavailable list as empty.
- Read the committed list for each new [catalog lookup](../packages/repo-catalog/index.ts). Search local repositories first. Recheck trust before provisioning a remote match. No restart is required. Save server changes before browser preferences and report partial success if browser storage fails.
- Migration: on first initialization only, import valid names from the [legacy SPINDLE_ORGS configuration](../packages/api-server/index.ts), deduplicate and record migration completion even for an empty list. Report skipped invalid entries. Never merge the variable back on restart. Point discovery errors to Settings → GitHub.

## Read-only server details

Show these effective values read-only from an authenticated, narrowly typed server response. If disconnected, show “Server unavailable” with Retry. Never infer effective values from defaults or expose environment dumps, tokens or session IDs. Changes require restarting the server.

| Item | Source and default | Meaning |
| --- | --- | --- |
| Data directory | [SPINDLE_HOME](../apps/server/index.ts) · **~/.spindle** | Holds SQLite, workspaces and bare repositories. Changing roots selects another store and does not migrate data. |
| Local port | [SPINDLE_PORT](../apps/server/index.ts) · **4321** | Loopback only. A port change creates a different browser origin with separate preferences. |
| External editor | [VS Code](../packages/thread-lifecycle/index.ts) · **code** on server PATH | Fixed integration. Explain how to install the launcher if opening fails. Never accept an arbitrary command. |

## Keep these choices in context

- Sidebar folders remember expansion locally by task and group. Snoozed and settled children start collapsed in task view. The narrow inspector is temporary. Neither needs a second control.
- Message drafts are tab-scoped. Review notes last until review closes. Authentication, session resumption, recovery limits and prompt size are implementation constraints. Leave them out of reset and export.
- Keep repository selection, branch, rename, snooze (15 minutes, 1 hour, 1 day), fork scope (full, committed, empty), settlement confirmation and rebase in their current workflows. Always inspect potential loss before discarding work.
- Provider sign-in, instructions, sandbox and permissions stay with the native tools. Report missing dependencies when used. Never silently switch providers.

## History

**Keep tool results for** applies to every conversation on this server. The default is **7 days** from each call’s completion. Enter a positive whole number of days. Shortening the period requires a count preview before saving. Expired results cannot be restored by extending the period. Messages, summaries, tool inputs and outcomes remain and can contain sensitive text.

## Delivery

**Merges for this task** lives on the task overview when there is a delivery plan. The default is **Confirm each merge**. Changing policy in either direction clears approval. Choose **Automatic**, review the order and approve automatic merges to opt in for one task. Settings cannot grant merge or push authority. The existing polling preference controls background observations. With polling off, use Refresh to check for changes. Startup still reconciles outstanding submissions.

**Archive completed tasks** applies across this server. The default is **Manually**. Choose **After a delay** and save a positive whole number of days to count from completion. Existing completed tasks are included. For tasks completed before the upgrade, the clock starts at upgrade. Reset section restores manual archival and seven-day tool result retention. Changing the delay never restores previously archived tasks. Search and reopen a thread to restore its task.

## Acceptance checks

1. Open on a fresh profile and a profile with existing dark, task and Claude choices. Verify both quick controls and Settings agree after saving, reloading and changing tabs.
2. Preview another theme, edit two sections, reset one and press Escape. Reopen and verify no change. Repeat with Save and verify only intended fields changed.
3. Change agent during a running turn and review defaults with comments pending. Verify neither session changes. Check the next new task and next review.
4. Test keyboard-only navigation, narrow screens, OS theme changes, blocked storage, offline server and malformed preferences. Verify errors retain edits and no real provider operation occurs on Save.

5. Add a mixed-case organization, reject a duplicate and a repository path, then save. Verify a second client sees the new list and discovery uses it immediately. Remove the last name, restart with the legacy variable still set and verify discovery remains local. Check stale writes and retained clones.

## GitHub · Poll pull requests (5d)

This server-wide preference covers linked open and queued pull requests, including active, snoozed and Delivery tasks. **Adaptive** checks pending checks and queued PRs every 30 seconds and other PRs every two minutes. Fixed options are 30 seconds, one minute, two minutes or five minutes. **Manual only** disables background reads. Refresh and Reconnect remain available. Save changes persists the preference across restarts. Reset section restores Adaptive and resets trusted owners. This setting controls GitHub reads independently of notification channels.

Delivery planning reacts to saved task PR changes. Manual only keeps background GitHub reads disabled. Linking a PR, refreshing manually or answering a delivery question can still trigger an agent review. The agent comes from the oldest task thread. Each revision requires explicit approval in the inspector. The command palette opens Delivery without approving it.

## Recap on return

In **General**, choose **Recap on return** (on by default) and **Idle minutes** (1–1,440 whole minutes, default 10). Save changes to apply them in this browser. Turning reminders off keeps **Recap this thread** available in Commands (⌘K or Ctrl+K). Search for **Recap on return** to jump to the preference.

After switching threads or leaving the window, return at or beyond the delay to see the latest request, result and explicitly labeled next step. Recent work restarts the delay. Dismiss hides automatic reminders for that turn. Refresh after a new reply or retry if history could not load. The card uses short excerpts and may omit details. Read the transcript for the full exchange.
