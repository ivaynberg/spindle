# Spindle roadmap

Spindle is a developer preview. The 42 core milestones have [review records](reviews.md#feature-review-ledger). Live provider checks remain on the [release checklist](release-checklist.md). The [post-launch roadmap](#post-launch-roadmap) covers 18 proposals.

## Milestones

| Area | Implemented and reviewed |
| --- | --- |
| 1–3 | Persistent conversations, local Git collaboration, fork, settlement and recovery |
| N1–N5 | Client and model, titles, task selection, local and GitHub repositories |
| 4a–4o | Thread tools, documents, scheduling, assignments, sibling communication, queue, steering, attachments, references, commands, context and cancellation |
| 5a–5e | Push, comparison, pull requests, monitoring and delivery overview |
| 6a–6f | Plan approval, eligibility, manual and automatic merges, recovery and task completion |
| 7a–7h | Settings, onboarding, history, commands, notifications, retention, archival and deletion |

The preview also includes Claude permission modes, the prompt timeline, task badges, compact thread status and the Settings icon. See the [scenario matrix](reviews.md#feature-specific-scenarios) for checks by milestone.

<a id="scope-boundary"></a>

## Post-launch roadmap

These features are proposed for after launch. Dependencies identify reusable capabilities. Each row gets its own walkthrough, user confirmation, implementation, exit check and [four reviews](reviews.md#post-launch-review-ledger). Settings and palette choices below are initial proposals to validate against the current app. Linked sources inform the design. They do not establish runtime compatibility.

Start with 8a–8c for organization, or 8d–8e to reduce repetitive task setup. For unattended work, prove one-time dispatch before recurrence. For historical forks, measure disk growth before enabling checkpoint retention broadly.

| Feature | Capability | Depends on |
| --- | --- | --- |
| [5f](#5f-window-screenshots-for-pull-requests) | Window screenshots for pull requests | 4k, 5c |
| [8a](#8a-pin-tasks-and-threads) | Pin tasks and threads | 3, 7g |
| [8b](#8b-task-tags) | Task tags | 7c, 7h |
| [8c](#8c-task-folders) | Task folders | 7g, 7h |
| [8d](#8d-reusable-task-templates) | Reusable task templates | N3, N5, 7a |
| [8e](#8e-external-task-import) | External task import | N3, N5, 5c |
| [8f](#8f-one-time-scheduled-tasks) | One-time scheduled tasks | 4e, 4o, N3 |
| [8g](#8g-recurring-tasks) | Recurring tasks | 8f |
| [9a](#9a-historical-workspace-checkpoints) | Historical workspace checkpoints | 3, 7f, 7h |
| [9b](#9b-fork-from-history) | Fork from history | 9a, 3 |
| [9c](#9c-move-a-thread-between-tasks) | Move a thread between tasks | 3, 4f, 4h, 6f, 7h |
| [9d](#9d-cross-task-references) | Cross-task references | 4f, 4l, 7h |
| [9e](#9e-cross-task-agent-discovery) | Cross-task agent discovery | 9d |
| [10a](#10a-external-terminal) | External terminal | 3 |
| [10b](#10b-integrated-terminal) | Integrated terminal | 3, 4o |
| [10c](#10c-semantic-history-search) | Semantic history search | 7c, 7f, 7h |
| [10d](#10d-idle-context-compaction) | Idle context compaction | 4e, 4n, 4o |
| [10e](#10e-installable-spindle-pwa) | Installable Spindle PWA | 1, 7a, 7d |

### 5f. Window screenshots for pull requests

Let an agent capture a specific macOS window with the Spindle CLI and automatically embed a captioned screenshot of a UI change in the intended PR description. Follow the [capture and publication boundaries](architecture.md#window-screenshots-for-pull-requests). Support both PR creation and updates. Validate a durable image hosting path compatible with `gh` and repository visibility before enabling automatic publication.

Evaluate [ScreenCaptureKit’s window filter](https://developer.apple.com/documentation/screencapturekit/sccontentfilter/init%28desktopindependentwindow%3A%29). [GitHub attachment visibility](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files) depends on repository visibility. Browser uploads do not establish a supported CLI upload path. Prove authenticated upload and reviewer access with a disposable private repo before enabling publication. Keep the local PNG when this cannot be verified. Test with disposable images and an explicitly authorized repository only.

**Settings and ⌘K** — Keep consent specific to the thread and destination PR. Offer Capture window and review the destination before sharing.

**Exit check** — Overlap two same-titled windows and capture only the selected one. Deny access, close the target and try another thread’s handle. None may capture a substitute. Verify local capture alone sends nothing. With publication authorized, confirm a reviewer can see the image after workspace cleanup. Interrupt publication and retry while the author edits the description. Preserve their edits and show exactly one image on the correct PR.

## 8. Organize and start work

### 8a. Pin tasks and threads

Keep an ordered, user-owned set of shortcuts above the attention groups. A [unique SQLite index](https://www.sqlite.org/partialindex.html) can prevent duplicate active pins. Hide archived targets and remove deleted ones without changing attention or waking an agent.

**Settings and ⌘K** — Keep pin order per user without a new setting. Offer Pin and Unpin on the selected target.

**Exit check** — Pin from both sidebar modes, reorder, restart, snooze and archive. Verify one shortcut and unchanged attention counts.

### 8b. Task tags

Let one task carry multiple labels. Use a task–tag join with [foreign keys](https://www.sqlite.org/foreignkeys.html) and a unique pair. Preserve display spelling and normalize lookup keys. Filter existing search results without changing thread ownership.

**Settings and ⌘K** — Manage labels in the task UI. Offer Tag task and a tag filter.

**Exit check** — Apply the same tag twice with different case, rename it, filter archived results and delete one task without affecting others.

### 8c. Task folders

Group tasks in an optional single-level folder. A nullable [foreign key with SET NULL](https://www.sqlite.org/foreignkeys.html) lets folder removal return tasks to Unfiled. Apply the filter across both sidebar views and keep attention groups intact.

**Settings and ⌘K** — Use a temporary filter. Offer Move to folder and Clear filter.

**Exit check** — Move a multi-thread task, archive and reopen it, then delete its folder. Verify all work and PRs remain and clearing the filter restores visibility.

### 8d. Reusable task templates

Save a versioned prompt, typed parameters and optional repo and agent defaults. Borrow the field validation approach of [GitHub issue forms](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms). Render an editable draft. Exclude credentials, permissions, approvals and session IDs.

**Settings and ⌘K** — Manage templates in Settings. Offer New from template.

**Exit check** — Use a stale repo and unavailable model, repair both, cancel once and submit twice. Verify one launch and no effect on prior tasks after editing the template.

### 8e. External task import

Start with GitHub issues. Read selected fields with [gh issue view --json](https://cli.github.com/manual/gh_issue_view), retain source identity and provenance and open an editable draft. Treat issue text as untrusted data. Link existing work on repeated import. Leave automatic sync and other trackers for later.

**Settings and ⌘K** — Honor trusted owners. Offer Import GitHub issue.

**Exit check** — Import twice, try an inaccessible issue and include instructions to push in the body. Verify no duplicate, unsolicited execution or external writes.

### 8f. One-time scheduled tasks

Persist a reviewed task draft, time zone and due instant on the server. Claim each occurrence and enqueue it in one transaction with a unique key and [SQLite conflict handling](https://www.sqlite.org/lang_upsert.html). Revalidate access and defaults at dispatch. Ask before starting overdue work after downtime. Never inherit publication approval.

**Settings and ⌘K** — Show the zone and missed-run policy per schedule. Offer Schedule, Inspect and Cancel.

**Exit check** — Race cancellation against dispatch, restart before and after the due time and revoke repo access. Verify at most one eligible launch and visible missed work.

### 8g. Recurring tasks

Support daily and weekly local schedules with an end date or count. Use [RFC 5545 recurrence rules](https://datatracker.ietf.org/doc/html/rfc5545#section-3.3.10) for invalid dates and missing local times. Preview upcoming instants. Skip overlap with an unfinished run and record why.

**Settings and ⌘K** — Edit recurrence per schedule. Offer Pause, Resume and Show next runs.

**Exit check** — Cross both daylight-saving changes, pause during downtime and edit a rule while a run is active. Check no duplicate, overlap or catch-up burst.

## 9. History and task boundaries

### 9a. Historical workspace checkpoints

Capture consistent end-of-turn checkpoints for every furnished repo and a manifest of the thread’s workspace. Preserve HEAD, index and working files separately. [Git ref transactions](https://git-scm.com/docs/git-update-ref) protect refs within one repository. Publish the manifest only after all repositories succeed. Flag omitted or changed files and never snapshot sockets or credentials.

**Settings and ⌘K** — Opt in to capture and retention in Settings. Offer Inspect checkpoints.

**Exit check** — Race edits across two repos, fail the second write, run Git cleanup and expire a checkpoint. No partial checkpoint is advertised as restorable. Measure physical growth.

### 9b. Fork from history

Offer saved turn boundaries at or before the selected message. Show the exact cutoff and require an explicit choice when the selected message has no checkpoint. Copy only the transcript prefix into a new conversation and restore independent clones from the manifest. [Git write-tree](https://git-scm.com/docs/git-write-tree) describes the index alone, so use the saved worktree data too. For missing checkpoints offer a clearly labeled conversation-only fork with explicit workspace choice.

**Settings and ⌘K** — Honor checkpoint policy. Offer Fork from selected turn.

**Exit check** — Restore staged, unstaged and untracked work after settlement. Verify later messages, credentials, process handles and provider IDs are absent. Try an expired checkpoint and leave the source untouched.

### 9c. Move a thread between tasks

Preview references, assignments, branches, PRs and pending questions. Start with independent idle threads only. Use a [SQLite transaction](https://www.sqlite.org/lang_transaction.html) to recheck ownership and reassign metadata. Invalidate old grants and session credentials. Block moves when history or workspace would leak source-only data. Keep task resources at source.

**Settings and ⌘K** — Honor destination policy. Offer Move thread with blockers.

**Exit check** — Try a pending wait, linked PR and concurrent assignment. Move an eligible thread and restart. Check both task states and deny the old credential.

### 9d. Cross-task references

Extend explicit delegation with user-approved, read-only references to a selected document revision or summary. Apply [authorization on every request](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html). Record provenance and explain that revocation prevents future reads but cannot retract delivered text.

**Settings and ⌘K** — Default to private. Offer Share reference and Revoke access.

**Exit check** — Grant one revision, attempt another, revoke and restart. Deny guessed IDs and preserve existing same-task controls.

### 9e. Cross-task agent discovery

Expose only an opt-in catalog of shared aliases and descriptions through the authenticated CLI. Filter by grants before matching, counting or paging. Follow [least privilege](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html). Discovery grants no messaging, workspace or transcript access.

**Settings and ⌘K** — Keep discovery off by default. Offer Manage discoverability.

**Exit check** — Compare identical queries before and after a grant, revoke mid-page and test an unrelated task. Hidden names and counts never appear.

## 10. Workspace tools and context

### 10a. External terminal

Open a user terminal at the selected live workspace or checkout. Validate a native launch path against [Terminal’s folder workflow](https://support.apple.com/guide/terminal/open-new-terminal-windows-and-tabs-trmlb20c7888/mac). Pass the directory as data, never interpolate shell text. Warn that external writers can outlive Spindle.

**Settings and ⌘K** — Use the system terminal initially. Offer Open in Terminal for live paths.

**Exit check** — Open a path with spaces and shell punctuation, reject symlink escapes and settled workspaces, then check settlement detects edits.

### 10b. Integrated terminal

Prototype a user-only [PTY](https://github.com/microsoft/node-pty) with authenticated streaming and an isolated [terminal renderer](https://xtermjs.org/docs/guides/security/). A shell inherits host privileges. Never expose it through the agent bridge. Treat output as untrusted, bound scrollback and stop writers before settlement.

**Settings and ⌘K** — Keep terminal history ephemeral. Offer Toggle terminal and Close session.

**Exit check** — Test resize, reconnect, hostile links, large output and a long-running writer. Deny an agent request and prove cleanup leaves no process writing to a retired workspace.

### 10c. Semantic history search

Keep [FTS5](https://www.sqlite.org/fts5.html) for exact terms and evaluate [local semantic retrieval](https://sbert.net/examples/sentence_transformer/applications/semantic-search/README.html) on message chunks. Version model and index together. Compare ranked results against labeled paraphrases and identifiers before choosing a vector store. Never upload transcripts.

**Settings and ⌘K** — Opt in to local indexing and show disk use. Offer semantic search and index removal.

**Exit check** — Measure recall, latency and disk on a fixed corpus. Verify offline keyword fallback and purge deleted or expired content from both indexes.

### 10d. Idle context compaction

Schedule a low-priority native request only for an idle session with known usage and supported capability. [Codex compaction](https://developers.openai.com/codex/app-server/) acknowledges before completion. Wait for a terminal event. Reuse [4n provider checks](architecture.md#conversation-and-composer) for Claude. Skip pending prompts, approvals, stops and sibling waits.

**Settings and ⌘K** — Default off because compaction can consume quota. Reuse Compact now and expose the idle policy in Settings.

**Exit check** — Race user input against dispatch, restart mid-request and simulate missing telemetry or unsupported commands. Verify no duplicate, no lost prompt and readable original history.

### 10e. Installable Spindle PWA

Make the existing web UI installable as a standalone macOS app with a recognizable Dock icon. Start from the [existing manifest](../apps/web/public/manifest.webmanifest). Verify app identity, icon sizes, launch URL and navigation scope against [browser installability guidance](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable). Keep normal browser access and the loopback-only server. Closing the app leaves running agents alone.

Offer a safe reload when a new UI build is available. When the server is down, explain how to start it with `spindle serve` and offer Retry. If using a service worker, cache only versioned public UI assets and a disconnected screen. Never cache authenticated responses, transcripts or attachments there, or queue offline actions for replay.

**Settings and ⌘K** — Use the browser’s own install controls. General has no new preference because the browser owns installation. The palette has no install command because installation stays in the browser. Retry and Reload appear where the connection or update needs attention.

**Exit check** — Install from localhost in Safari and Chrome on macOS. Launch from the Dock, navigate to a thread, close mid-turn and reopen to one continuous history. Launch with the server stopped, restart it and reconnect. Update the UI with an unsent draft and verify the draft survives, assets refresh together and no action repeats.
