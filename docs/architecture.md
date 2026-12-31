# Spindle architecture

Spindle organizes coding work around an outcome that can span several GitHub repositories. The user opens a **thread** to talk to an agent. Its **task** owns the shared context, branches, pull requests, and delivery plan. Most tasks have one thread, so the task container stays out of the way.

The [roadmap](roadmap.md) distinguishes implemented behavior from proposed features and outstanding release checks.

[Work model](#task-and-thread-model) · [Runtime](#runtime-and-storage) · [Git](#repositories-and-git) · [Lifecycle](#thread-lifecycle-and-recovery) · [Collaboration](#collaboration) · [Delivery](#delivery-across-repositories) · [Desktop](#sidebar-and-progressive-disclosure) · [Agent permissions](#cli-and-server-boundary)

## Task and thread model

| Entity | Ownership and lifetime |
| --- | --- |
| Task | One outcome. Owns decisions, shared documents, repository associations, PRs and their dependencies. |
| Thread | One conversation in one task. Its agent and model are fixed at creation. Its history survives workspace cleanup. |
| Agent session | One execution of a thread. At most one active session per thread. Keep the provider conversation ID for resumption. |
| Workspace | One thread’s launch directory and filesystem boundary. Created on demand, reclaimed on settlement, and reconstructed on reopen. |
| Repository | One registered GitHub repository backed by a central bare clone shared across tasks. |
| Task repository | A repository’s role, target branch, starting commit, and shared branches within a task. |
| Furnished repository | An independent local clone inside one workspace. The UI calls its checkout a worktree. It has its own Git metadata. |
| Pull request | A task-owned change identified by repository and PR number. Record its head branch, head SHA, and target branch. |
| Delivery | A task’s dependency graph, merge policy, approvals, external prerequisites, and execution history. |

### Starting work

- **New thread** defaults to a new task. Leave its name blank for automatic naming, supply a new name or choose an existing task to start a sibling. Adding a thread reopens a settled task without resuming its other threads. Automatically name each new thread and keep titles editable. Choose the client and model and optionally furnish multiple local or trusted GitHub repositories before the first turn. See the [agent guide](agent-integrations.md).
- **Add thread to this task** starts a sibling with shared task context only. It has a fresh workspace and receives no automatic transcript or summary of other threads.
- **Fork thread** starts from the current conversation state only at launch. It copies the history into an independent sibling. Each time, choose a workspace including uncommitted edits, committed changes only, or a clean workspace. The source remains unchanged.
- Users start tasks manually at launch. A thread stays in its original task. To select its agent, use the explicit creation choice, then the task default, then the global default.

### Automatic titles

The first send transaction stores the opening message and independent provisional titles. A supplied task name bypasses task naming. The API starts workspace activation and schedules one separate request for a thread title, without awaiting generation. The naming adapter receives only the opening message, the client and a shutdown signal. It runs outside the workspace and returns no session identifier. The store applies results transactionally only to eligible fields. A new unnamed task takes its first thread’s generated title. Only that thread can name the task. An explicit name or later edit takes precedence for that field. Existing titles are never regenerated. Delivery keeps its task overview and the command palette distinguishes the overview from the thread by their result details. Naming needs no Settings preference. Within the same immediate SQLite transaction, the store compares a generated task title with all other task titles, including settled tasks, after trimming and lowercasing. It uses the first free numeric suffix from (2) on collision. This rule preserves deliberate duplicates and never changes task identity. A manual rename revokes that permission even when the user restores the provisional text. Existing thread titles inherited from tasks are copied during migration. No naming work is replayed on startup.

## Runtime and storage

Run Spindle from a source checkout on macOS. Start the server manually with `spindle serve`. The web UI and API use loopback interfaces only. [Feature 10e](roadmap.md#10e-installable-spindle-pwa) covers standalone PWA installation, updates and disconnected startup. The server, agents, workspaces, and Git store live on the development machine. Closing the UI leaves the server running. Agent work, monitoring, and delivery continue while the server runs. Only operations needing approval pause.

The manifest identifies the app at `/` on the existing loopback origin. Installation stays in the browser, with no Settings preference or palette command. The recovery worker passes app navigations to the network and returns a built-in disconnected document on network failure. It never stores responses or intercepts API calls. Retry requests the same route. A new server still requires the one-time link, exchanged only against the current origin.

The connected UI checks the public HTML on connection, on return to the tab and once a minute while visible. It compares the Vite entry script and stylesheet URLs and verifies that the new files exist before offering and accepting Reload. Navigation loads one fresh document with its matching hashed assets. The composer restores its session draft. Pending writes and unsaved attachments block the update. Mutations run without offline queuing or automatic retries.

On first launch, check the environment silently. Show installation guidance only if neither Codex nor Claude Code is installed. Surface other missing dependencies and authentication problems when the relevant operation is invoked.

| Area | Launch choices |
| --- | --- |
| Project | TypeScript monorepo with thin server, CLI and PWA applications composed from [atomic Yarn workspaces](package-boundaries.md) |
| Server and CLI | Node.js, Express, SQLite through Drizzle ORM |
| Web app | React, Vite, Tailwind CSS, shadcn/ui, TanStack Router |
| Data and UI state | tRPC, WebSockets for live updates, TanStack Query for server data, Zustand for local state |
| Development | Vitest, Playwright, Biome for the Spindle monorepo. Furnished repositories keep their own tooling. |

### Code organization and review

Decompose each capability into independently testable packages with explicit public exports. Separate domain decisions, orchestration, external adapters, and UI components. The [package map](package-boundaries.md) describes dependency rules and automated checks. Every implementation feature closes with [four specialist reviews](reviews.md) covering UX, graphic design, architecture, and code complexity.

### Three communication paths

| Participants | Channel | Purpose |
| --- | --- | --- |
| PWA and server | Local tRPC and WebSockets | User commands and live activity |
| Server and agent process | Structured JSON over stdin and stdout | Start, resume, stream events, steer and request approvals |
| Agent’s Spindle CLI and server | Authenticated Unix socket inside the workspace | Request scoped operations outside the thread’s filesystem boundary |

The server launches each agent in the workspace root. Provider adapters translate between CLI protocols and Spindle’s session model. Neither provider SDKs nor MCP are used.

- **Codex** runs as a persistent `codex app-server --listen stdio://` subprocess using bidirectional, newline-delimited JSON-RPC.
- **Claude Code** runs as a `claude` subprocess with `stream-json` input and output.

### Local browser access

The loopback server exchanges a one-time launch fragment for a bearer credential held in origin-scoped browser storage. HTTP calls present the credential explicitly. The browser obtains a single-use ticket valid for ten seconds for each WebSocket connection. The server checks the host and browser origin. Restarting invalidates credentials. Opening a new launch link in another tab restores access for tabs at the same origin. Drafts use tab-scoped session storage. Provider processes receive no browser credential.

### Persistence and retention

Spindle holds an exclusive SQLite transaction on a dedicated lock file beside the database for the server lifetime. This prevents two servers from recovering the same working thread. Before handing a turn to a real agent, Spindle persists dispatch intent. If recovery finds a completed Codex turn, it appends only the missing suffix after checking the saved prefix. If delivery may have happened but completion cannot be established, preserve the transcript and require explicit resubmission. This also applies to a crash before the first token arrives.

SQLite outside the workspaces is authoritative for Spindle application state. It stores conversations, task context, preferences, session IDs, queues, PR relationships, delivery progress, and the full-text search index. Git stores code and commit history. Provider session files can help resume a conversation. Spindle does not maintain duplicate JSONL transcripts.

Save user and agent messages, tool calls, results, and activity summaries. Exclude raw provider event streams. Expire every raw tool result after a configurable period (default **7 days** from completion). Keep tool inputs, names and execution status. Exclude raw output from search and cleanup diagnostics. Preserve all remaining conversation history through settlement and archival. Deleting a task removes its history, remaining results, and associated search entries.

## CLI and server boundary

The authenticated Settings API stores a revisioned list of [environment rules](settings.md#agent-environment-variables). The server rejects stale edits and requires explicit confirmation for full access. The settings domain parses and matches patterns. The agent process adapter selects values at launch, including for short requests. The browser receives rules and uses sample names for previews. The palette opens the editor without changing policy.

At the start of each agent session, Spindle injects brief instructions describing the workspace boundary and the purpose of the `spindle` CLI. Agents run `spindle --help` to discover commands on demand.

Custom instructions come from each agent’s native configuration and repository instruction files. Spindle provides no separate custom instruction settings.

Native agent actions such as editing files, running commands, and accessing the network follow each CLI’s existing permission configuration. Spindle separately authorizes its own operations, including furnishing repositories, creating threads, and publishing to GitHub.

Managed macOS environments may already run agents in hardened sandboxes. Spindle respects those restrictions and each CLI’s native permissions. It adds no OS-level sandbox of its own. A supported configuration must restrict agent file access to the thread workspace while allowing the Spindle CLI to communicate through its socket. Launching in the workspace alone does not enforce this restriction.

Spindle requires explicit user authorization for GitHub pushes through its server. A native CLI with independent credentials and network access could push directly outside that approval path. The rule still applies to agents, but Spindle cannot enforce it on those direct operations.

The server authenticates each session independently of caller-supplied task and thread IDs. It chooses paths, rejects traversal and symlink escapes, and exposes specific operations only. It must not execute arbitrary shell commands or trust workspace-controlled Git configuration and hooks with server privileges. Keep GitHub credentials outside agent workspaces. Allow reading published sibling work within the task, deny direct writes to sibling workspaces, and gate merges on the configured approval policy.

**Proposed CLI surface.** Support `--json`, stable exit codes, and actionable errors. The server treats PR dependency commands as proposals. They cannot grant approval.

| Purpose | Example commands |
| --- | --- |
| Discover and provision repositories | `spindle repo list`, `spindle repo search payments`, `spindle repo furnish acme/backend` |
| Manage local clones | `spindle repo status`, `spindle repo release acme/backend` |
| Read task context | `spindle task show`, `spindle task repos`, `spindle task decisions`, `spindle task progress` |
| Coordinate threads | `spindle thread list`, `spindle thread changes api`, `spindle thread message api "Is the contract ready?"` |
| Exchange code locally | `git fetch spindle`, `git rebase spindle/feature`, `git push spindle HEAD:refs/heads/feature` |
| Prepare delivery | `spindle pr list`, `spindle pr create`, `spindle pr depend backend#891 shared-types#142` |
| Inspect delivery | `spindle delivery plan`, `spindle delivery status` |

## Repositories and Git

### Storage layout

Feature 2 uses a flat workspace directory with short, server-assigned keys. The CLI reads its private capability from the reserved `.spindle` directory and uses the sibling `.s` Unix socket. The server replaces the reserved tools and rotates the capability on startup. Store no user files there. Example paths follow. Each furnished repository has its own `.git` directory.

```text
~/.spindle/
├── spindle.sqlite
├── repositories/acme/
│   ├── backend.git/
│   ├── frontend.git/
│   └── shared-types.git/
└── w/
    ├── 80c828e84ea94ced8949/              ← API agent CWD
    │   ├── .spindle/
    │   ├── acme--backend/
    │   └── acme--shared-types/
    └── 751c828de37344149321/               ← UI agent CWD
        ├── .spindle/
        ├── acme--frontend/
        └── acme--shared-types/
```

### Furnishing a repository

New thread searches the managed store and trusted GitHub owners independently. Local matches take precedence by canonical owner/name. Discovery uses paginated gh queries and never clones. Local choices must still exist at submission and use their local tip offline. Only explicit GitHub choices can authorize a missing clone. The server persists those names with preparation, prefers any copy that has since arrived and, under the repository lock, checks the current trusted owner and the accessible GitHub full name before a download. It checks trust again before installing the staged bare repository. It stores the ordered, deduplicated queue with the opening event in the same SQLite transaction. While the queue exists the session is busy and the first agent turn cannot start. The separate title request can run during preparation. Failed access checks and interrupted downloads persist a safe failure category so retries never depend on parsing provider output. The bridge uses the same repository lock, staging, reservation and local clone as the CLI. A restart resumes unfinished preparation and leaves a failed item paused. Retry or removal must match the failed head. Removal clears an unplaced reservation only if the checkout path is empty. If files remain, the user must repair or move them first. Cleanup errors after atomic rename are logged separately from installation failures. When the queue drains, the bridge checks each retained directory and its Git metadata before the normal turn runner takes over. A missing worktree pauses the launch again. Retry uses its reserved base. The tab keeps the submission ID for replay of the same draft after a lost response.

Agents may furnish any registered repository without user approval, even when it is new to the task.

When Codex or Claude starts or resumes, Spindle tells it to reuse the current thread’s checkout, search when the owner is unclear, and use `spindle repo furnish OWNER/REPO` for missing checkouts. Agents should ask about ambiguous names and report provisioning failures without cloning or adding worktrees themselves. Git operations inside furnished repositories remain available. If the socket is denied, reuse an existing checkout or ask the user to choose **Add repository** in the inspector.

Both providers receive the full output of the bundled `spindle --help` alongside these instructions. The first request runs the trusted client with Node and caches the result for the server process. On failure or timeout the explicit instructions remain available until restart. This guides agent behavior without enforcing shell restrictions. Existing GitHub trusted owner settings still govern discovery. No new preference or command palette action is needed because agents receive the reference automatically.

When resolving a repository, first search Spindle’s central bare repository store. Do not scan other local checkouts. If there is no match, search the configured GitHub personal accounts and organizations. Edit [trusted owners](settings.md#github--trusted-owners) under Settings → GitHub. SQLite owns the list after a one-time import from `SPINDLE_ORGS`. These owners are trusted for discovery and provisioning. Automatically register and clone a unique match without asking for approval. If the repository is ambiguous or missing, ask the user to identify it.

1. The agent runs `spindle repo furnish acme/backend` from its workspace.
2. The server authenticates the session, checks repository access, and resolves the destination under the assigned thread root.
3. The server creates or refreshes the bare clone and resolves the requested base to a commit. When joining a shared branch, start at its current local tip.
4. The server runs `git clone --local` from the bare repository into a staging directory, creates a thread branch at the selected commit, and replaces the filesystem remote with a task-scoped Git remote served through the CLI. Coordinate cloning with fetches and maintenance to avoid races.
5. The server places the prepared clone in the workspace and returns its relative path, branch, and base SHA. Repeated requests return the existing clone without resetting local changes.

The agent handles setup, dependency installation, scripts, environment variables, secrets, and development server port conflicts through existing tools. Spindle runs no automatic setup scripts and provides no repository secret injection or port allocator.

### Storage trade-offs

[Local Git clones](https://git-scm.com/docs/git-clone) can hardlink object files on the same filesystem. Each clone keeps its own refs, index, and checkout. Linked worktrees and clones using Git alternates would require access to metadata or objects outside the thread root.

**Hardlinks are a trust assumption.** An in-place write to a shared object can damage the bare repository and sibling clones. A CWD restriction alone cannot prevent this. Start with trusted local agents and treat shared objects as immutable. If stronger isolation is needed, evaluate copy-on-write clones or independent copies. A local clone may also contain objects from other tasks in the same bare store. Do not rely on Git ref names for confidentiality.

Working files, installed dependencies, build outputs, and repacked objects still consume space. Provision only requested repositories. Before releasing a clone, check for untracked files, uncommitted changes, and unpublished commits. Preserve work until the user has explicitly chosen to discard it or Spindle has verified that it can be restored.

### Local publication and GitHub pushes

| Action | Effect | Authority |
| --- | --- | --- |
| Commit in the thread | Records local work in that clone only. Still at risk on settlement. | Agent |
| Push to `spindle` | Shares commits with the task through the central bare store. Sufficient for restoration. | Agent decides when ready |
| Push to GitHub | Updates the remote PR branch and may trigger CI. | Explicit user request |
| Merge a PR | Integrates the GitHub head into its target branch. | Approved delivery plan and task merge policy |

Threads may create and name local branches freely. Any sibling can contribute to a task-owned PR, including siblings created independently. One repository can have multiple concurrent or follow-up PRs. A merged PR stays in the task history. A follow-up can use a new branch and PR within the same thread.

The server uses `gh` and its existing authentication for all GitHub integration, including discovery, PRs, checks, and merges. Use `gh api` when needed and Git’s configured transport for repository data.

### Git synchronization

Git is the only code synchronization mechanism. Keep task branches in the bare repository separate from GitHub tracking refs, including before a PR exists. No mandatory integration branch or checkpoint protocol is required.

Only threads belonging to the task that owns a shared branch can publish to it. The server checks the authenticated thread’s task against the branch owner on every local push. Furnishing the same repository in another task grants no write access to that branch. Settling a contributor releases its workspace and leaves the task’s published commits intact.

Retain local task branches until the owning task is deleted, including through settlement, completion, and archival. Reopening a thread restores access to those branches. Local commits awaiting a GitHub push do not by themselves keep a task in Delivery.

**Local transport.** A `git-remote-spindle` helper connects Git to the server through the authenticated CLI socket. It exposes authorized task branches under the local remote name `spindle` without opening the central store by path.

The bare store keeps upstream heads outside the task namespaces. Task branches live at `refs/namespaces/<task>/refs/heads/<branch>`. Recovery refs are reserved for the later lifecycle work. A server-controlled pre-receive hook checks every proposed ref, including branch ownership across namespaces. The server serializes pack sessions and checkout staging by repository. It reserves checkout metadata before atomic rename so a retry can finish after interruption.

1. The agent publishes with `git push spindle HEAD:refs/heads/feature`. Allow branch creation and fast-forward updates. Reject history rewrites and deletions.
2. During active work, agents fetch at their discretion. Spindle sends no notifications for branch advances. If the push is rejected, the agent can run `git fetch spindle` and `git rebase spindle/feature`, resolve conflicts, test, and retry. Independently started threads can cherry-pick selected commits.
3. Spindle never silently changes a sibling checkout. The user can explicitly request a rebase on reopen. If GitHub has diverged, stop the external push and let a thread reconcile it.

## Thread lifecycle and recovery

### Scheduling and recovery

Settings → Parallel work defaults to 20 slots per provider across all tasks. Increasing capacity starts eligible work immediately. Reducing it lets active turns finish. Each thread has one durable execution ticket. Direct requests and promoted follow-ups take priority. After five minutes, a waiting sibling request joins the same priority group. Within a group, original enqueue time and then ticket number determine order. Waiting for a sibling releases the provider slot. Reacquire it before continuing. A thread’s sidebar status does not indicate whether it occupies a slot.

On orderly shutdown, gracefully interrupt running threads. Persist unfinished work separately from messages queued within a conversation. On restart, automatically resume interrupted work and scheduling under provider limits, excluding turns with a recorded user stop request. Preserve pending approvals.

After shutdown or a crash, resume by provider conversation ID first. If unavailable, start a new session with the same agent and model, restoring saved context from SQLite. Preserve the thread and existing workspace. Check whether interrupted operations already completed before retrying them.

The conversation store commits each execution ticket with its user event and retires it with the terminal event. Composer follow-ups stay in their own ordered list until promotion. The exclusive database owner converts abandoned running tickets to interrupted work. The runner admits only ready workspaces and releases capacity when a turn ends. An idle command catalog holds no execution slot. Pending approvals retain their identifiers and consume no slots. Sibling features supply those requests through the store.

For an already dispatched turn, the Codex adapter matches the saved turn ID and transcript prefix before accepting a completed reply. When recovery cannot establish completion, including Claude turns without a verifiable remote result, Spindle pauses for review. The user can check available provider history again, confirm completion after inspecting effects, or verify the process stopped without effects and retry the whole prompt in a fresh session. Each decision checks the current ticket. Spindle never infers that a command failed from a missing reply.

### Settlement and reopening

1. Inspect every clone and workspace-level file for unpublished commits, stashes, staged or unstaged edits, and untracked or ignored files containing user work. If anything would be lost, show it and offer **Discard changes and settle** or **Cancel settlement**. Cancel leaves the workspace intact.
2. Record each repository, branch, and published commit SHA. A thread that only checked out a published revision can restore that starting SHA. Verify the retained commits are available before reclaiming the workspace. Private Git refs under `refs/spindle/recovery/<thread>` keep these commits reachable if the shared branch moves or is deleted.
3. On settlement, reclaim the workspace immediately. Discard only confirmed unpublished work. There are no private workspace snapshots. Local publication is sufficient. No GitHub push is implied.
4. Reading a settled transcript does not start an agent. An explicit reopen or a sibling question resumes the thread. Reconstruct the published checkouts at the recorded SHAs, with no automatic pull or rebase. Never restore discarded work.
5. On reopen, notify the user of newer shared commits and offer **Rebase**. Apply clean rebases on request. Hand conflicts or local edits to the thread’s agent to resolve without discarding work.

Feature 3 uses a temporary Git directory for inspection. The server reads clone objects and copies the index and refs without loading checkout hooks or configuration. A workspace fingerprint binds confirmation to the inspected files and recovery points. SQLite records settlement before the workspace moves to a temporary retirement path. A second check there gates deletion. A failed rollback preserves the remaining copies for inspection. See [recovery limits](development.md#operating-limits).

## Collaboration

### Conflict Prediction

An open thread can request a scan of its task when the server flag is enabled. The server derives all checkout paths and shares concurrent requests for the same task. It excludes archived tasks and settled threads. The browser polls every 30 seconds in the foreground, independently of transcript updates. The inspector and **Show possible conflicts** in ⌘K open the same comparison.

A local child process runs Git in disposable inspection directories. Each comparison uses the two HEADs’ merge base and snapshots of the current on-disk files, including nonignored new files. The real indexes and refs are untouched. Distinct edits covering common base lines or the same insertion point are flagged. Equal edits and adjacent ranges are skipped. The scanner verifies the snapshots again before returning a pair. Ambiguous ancestry, unsupported binary edits, oversized comparisons and changed or inaccessible checkouts produce an incomplete result. Each pair requires four snapshots including verification, so large groups can reach the 60-second worker limit. The parent removes temporary scan files even on timeout and rejects results if the eligible worktrees changed. The scan never pushes or merges changes.

### Automatic Conflict Coordination

An authenticated scan mutation can also reconcile notices when both experimental preferences are on. The server checks the saved settings revision after scanning. It derives participants and paths from the scan. A SQLite transaction creates one shared notice for each active overlap, keyed by task, thread pair, repository, path, merge base and line. The two thread inboxes read that row directly. Retrying the same scan cannot duplicate delivery. No patch text is stored. A complete scan closes absent overlaps. An incomplete result never closes one. A later recurrence gets a new ID.

The workspace bridge binds each proposal to the calling thread. A claim proposes the caller, and yielding proposes its peer. Matching proposals record agreement. Different proposals require a human decision in the two threads or the optional Decision Inbox. Only the authenticated web action can settle a disagreement. Duplicate choices are idempotent and competing changes fail. All participants see the same owner. The notice never queues a turn, changes a provider permission or authorizes a merge.

### Decision Inbox

With the server flag enabled, an active agent can use `spindle decision ask` to request one human decision at a time. The workspace socket identifies the thread. A stable key makes a repeated question idempotent. The agent finishes its turn to release capacity. Ordinary messages and sibling questions do not create decisions.

The sidebar and **Open Decision Inbox** palette action show explicit questions from unarchived tasks. Document access, assignment reviews, execution approvals and delivery questions link back to their own screens. An answer grants no permissions. Saving the answer and inserting a user turn share a SQLite transaction. Retrying an identical submission succeeds without another turn. Competing answers cannot replace the first. Thread deletion cascades to its decisions.

### Agent permission to create sibling threads

The user controls whether agents can create sibling threads per task. All threads in a task share the policy. Agents cannot change it.

The thread inspector shows **Sibling threads** below the task name for open threads. It offers **Never**, **Ask me first** (global default), and **Automatically**, subject to the provider concurrency limits. A single approval request can list several proposed threads and their assignments. **Allow** approves that batch only. **Always allow for this task** also changes the task policy. No setup is required when starting a conversation.

### Assignment lineage and sharing

The workspace socket supplies the planner identity. Each proposal has a planner-scoped replay key and a local plan revision. Only browser decisions can change task policy or authorize cross-task routes. Recheck the plan, policy and destinations inside the transaction that creates all tasks, sessions, first prompts and sibling execution tickets. Roll back the batch on any failed insert. Launch workspaces after commit. A repeated request key returns the previous disposition and cannot launch another batch. At first admission, the scheduler rechecks the source revision against the opening ticket. Changed or missing plans stop that worker before dispatch. Interrupted provider sessions retain their separate recovery path.

Workers stay peers in their destination task. Link each to its assignment, reviewed plan and originating thread. New tasks have one parent and read eligible ancestor documents. An existing destination acquires no parent. Only its assigned worker inherits the originating task’s eligible documents. Ordinary visibility is Descendants. Private documents require explicit sharing outside their owning task. Workspace visibility permits all threads to read. Explicit grants can deny access, copy a version or allow live reads or writes. A copied version is independent of future edits. Revocation cannot recall previously read contents. Shared reads use the separate assignment interface and do not implicitly subscribe the destination to source changes.

Reports and review decisions advance the assignment revision independently of plan text. Deliver requested notifications as durable sibling turns after active work and queued prompts finish. Workers finish their turn when waiting for approval or results. Notifications do not interrupt active providers. CLI requests never change user policy.

### Sibling communication

Feature 4g stores each message as a recipient conversation event. The workspace socket identifies the sender. In one SQLite transaction the store checks for a distinct recipient in the same task and records the sender ID, title at send time, message ID, recipient, text and timestamp. The browser links by thread ID and deduplicates overlapping history by event position. Messages stay visible outside folded activity and never enter provider prompts or advance simulated recovery. Agents read their own inbox explicitly. A fork keeps historical messages in the copied transcript without inheriting inbox deliveries. Reading messages does not wake a thread or consume a provider slot.

Agents can send asynchronous messages to sibling threads within the same task. They can also ask a question and wait for a reply from the recipient. While awaiting a sibling’s reply, the thread stays in **Working** with a **Waiting on thread** indicator naming the sibling. **Waiting** is reserved for requests that need human attention.

A question automatically resumes a settled recipient. The same task reopening rule applies as for a manual resume. A snoozed thread answers in the background, stays in **Snoozed**, and keeps its original wake time.

Spindle detects circular waits between threads and escalates them to the user. Unanswered sibling questions time out after a configurable interval that defaults to 15 minutes.

### Shared task documents

Shared documents belong to a task throughout its lifetime. Only the server accesses the store. Agents use the workspace CLI with or without attached repositories. Git operations do not publish, revert or synchronize task documents. Local copies are optional and independent.

The workspace bridge authenticates the thread and derives its task from the server registration. The existing command frame carries the byte count. After acknowledgement the client sends up to 1 MiB of UTF-8 text and half-closes. A length mismatch or invalid text rejects the write. The conversation store owns the SQLite table keyed by task and case-sensitive name. Only the latest body and revision are retained. Deleting the task also deletes its documents.

Use `spindle docs list` to discover names and versions. Reads emit the exact text on stdout. Writes accept stdin. After stdout and any version file succeed, the CLI acknowledges the snapshot on the authenticated socket. The server records the version for that thread, task and document before confirming success. A lost final reply can leave a committed subscription. Retrying is safe. Listing and writing do not subscribe.

At the next fresh turn the runner compares subscribed versions with current documents, excluding the thread’s own latest writes. It appends names and versions to normal and restored provider input only. For more than 32 changes the notice includes a count and directs the agent to list versions. The fixture simulates the boundary without echoing notices. Provider readiness advances only the versions offered, so intervening updates remain pending. A startup failure before readiness preserves the notice. Reads and delivery advance monotonically. Active turns, steering, saved user messages and scheduling are unchanged.

```sh
spindle docs write plan.md --create < draft.md
spindle docs read plan.md --version-out plan.version > local-plan.md
# Edit local-plan.md, then publish against the version read.
spindle docs write plan.md --if-version "$(cat plan.version)" < local-plan.md
```

The read returns content and version from the same snapshot. The server atomically checks that the name is unused on creation or that the expected version matches on update. A conflict leaves the stored document untouched. The CLI exits nonzero and reports the conflict on stderr so the agent can fetch the latest version, reconcile its draft, and retry.

## Window screenshots for pull requests

**Proposed workflow for [feature 5f](roadmap.md#5f-window-screenshots-for-pull-requests).** The user selects a specific app window for the thread. The agent runs `spindle screenshot --window <handle>` through the authenticated CLI bridge. The server verifies the thread-scoped handle and window identity at capture time and returns a PNG attachment reference. Keep the agent confined to its workspace. If permission is denied or the window disappears, report the problem and allow reselection. Never fall back to the active window, a title match or the full desktop.

The user can authorize automatic inclusion of UI screenshots for a particular repository and PR or pending PR creation. Capture alone grants no permission to share. The server uses `gh` to update a dedicated screenshots section with descriptive alt text and captions. Preserve unrelated Markdown and reconcile retries against the current body. Keep images accessible to reviewers after the thread settles without widening repository access. If private hosting or publication fails, retain the local attachment and report the failure. Do not silently publish to a public host or push files to the code branch.

## Delivery across repositories

Agents propose merge dependencies between PRs. Each proposed dependency requires user approval before it becomes part of the delivery plan.

Users configure merge approval per task. After approving the delivery plan, they can require confirmation for every merge or allow automatic merges in dependency order once all checks, reviews, and other prerequisites are satisfied.

When CI fails, notify the user only. Do not automatically resume an agent, attempt a fix, or push changes. A failed required check blocks the affected merge and its dependents.

When someone leaves a PR review comment, notify the user only. Do not automatically start or resume an agent, reply, or change code.

If a PR closes without merging, pause its dependents and keep delivery open. Ask the user whether to abandon the PR, replace it with another PR, or reopen it. Recheck affected dependencies before continuing.

A task owns a directed acyclic graph of PRs. An arrow means the prerequisite must be satisfied before its dependent can merge.

```text
                      ┌──→ backend #891 ───┐
shared-types #142 ────┤                    ├──→ infrastructure #76
                      └──→ frontend #423 ──┘
```

In this example, backend and frontend can proceed independently after the shared types are available. If consumers require a published package, the publication is an explicit prerequisite. Merging the types PR alone does not satisfy it.

### Execution and recovery

1. Reject cycles and unresolved prerequisites. Present merge order, checks, reviews, and proposed dependencies for approval. Changing dependencies or merge policy invalidates prior plan approval.
2. Before merging, verify the expected GitHub head SHA, branch protections, checks, reviews, and upstream gates. Independent branches can proceed while another branch is blocked.
3. If an upstream change requires downstream edits, flag the affected threads. Agents can reconcile changes locally. Pushing a revised branch still requires an explicit user request, even under automatic merging. Recheck the new head before merging.
4. Persist results. On recovery, reconcile with GitHub and skip completed operations. Cross-repository merges are not atomic. Recovery may require a new PR or explicit revert.

### Delivery, completion, and archival

| Condition | Task behavior |
| --- | --- |
| At least one thread is active or snoozed | Keep the task accessible through those threads. Display delivery status independently. |
| All threads settled, delivery outstanding | Show the task once in **Delivery** in either sidebar view, including blockers. Keep each thread settled. |
| All threads settled, no outstanding delivery | Complete automatically and show in **Settled**. This includes tasks with no PRs or other delivery obligations. |
| A thread resumes or a new PR is associated | Reopen the completed task automatically. Other settled threads stay settled. |

Delivery finishes when all required PRs merge and all required gates succeed. A user-approved abandonment removes that requirement after rechecking dependencies. Finishing delivery never forces an active thread to settle.

Users can archive completed tasks manually or automatically after a configurable period. Archiving removes them from both sidebar views and retains searchable history. Unarchived task names are unique ignoring case and surrounding whitespace. Settlement reserves the name. Archival releases it for reuse. Reopening an archived task returns it to the appropriate sidebar section after resolving any name conflict with a new name.

## Sidebar and progressive disclosure

The selected desktop layout is **A · Conversation**. Keep the attention sidebar on the left, the active conversation in the center, and an always-visible inspector on the right. Support light and dark themes.

With one unarchived thread, use one inspector containing worktrees, pull requests, delivery status, and notes. Omit the Thread and Task headings. Changing the layout preserves note ownership.

With multiple unarchived threads, stack two sections vertically in the inspector. **Thread** comes first with the selected thread’s worktrees and notes. **Task** follows with the parent task’s pull requests, delivery status, and shared notes. Both sections share one scroll area. Open diffs and delivery details from the corresponding entries.

Both sidebar views flatten tasks with one unarchived thread into a single conversation row. Adding a sibling reveals its parent in place. Returning to one unarchived thread flattens the hierarchy again. Snoozed and settled siblings still count. Additional repositories or PRs alone never reveal the hierarchy.

### Attention and grouping

In priority order, **Waiting** requires human input, **Working** includes active work and sibling waits, **Snoozed** defers attention until wake, and **Settled** releases the workspace. Insert the task-only [Delivery section](#delivery-completion-and-archival) between Working and Snoozed when needed.

Both views use the same four thread states. While a task appears in Delivery, suppress its settled rows in both views.

| View | Placement of a multi-thread task |
| --- | --- |
| **By thread** | Place each thread in its own state section. Group siblings under a task heading within each section. A task heading can appear in several sections, but each thread appears once. |
| **By task** | Show the task once, in the highest-priority state among its unarchived threads. A collapsed row summarizes counts by state. Expanding it shows children in priority order, with snoozed and settled groups folded by default. |

For example, suppose the permissions task has an API thread waiting for a decision and a UI thread still working. A separate timeout fix has one waiting thread.

```text
By thread                         By task
Waiting                           Waiting
  ▾ Permissions                     ▾ Permissions
      API                               API  · Waiting
  Fix timeout                           UI   · Working
                                    Fix timeout
Working
  ▾ Permissions
      UI
```

When the API agent resumes work, its row moves to Working in **By thread**. In **By task**, the entire permissions group moves to Working and keeps its expansion state. The timeout fix stays in Waiting in both views.

### Interaction and persistence

- The grouping toggle changes only client-side presentation. Save the preference locally. Preserve the selected thread, conversation scroll position, and running sessions. Switching views never changes thread state or task membership.
- Remember expansion separately for each view. In **By thread**, track expansion by task and section so collapsing one occurrence leaves the others alone.
- In **By task**, selecting a task label opens its highest-priority thread. The chevron controls expansion. A next-waiting shortcut can reach waiting conversations inside collapsed groups.
- Keep delivery status independent of attention. A task with all threads settled may still be awaiting CI. Surface a blocked merge as a delivery indicator without changing any conversation’s state.

The default is **By thread**, with the toggle in the sidebar’s view options. The views look identical while every task has a single thread.

### Pinned tasks and threads

Use the pin beside a task heading or thread in either grouping. Pinned appears above the attention groups. A shortcut opens the task overview or thread. Use the arrow buttons to move a shortcut one place. The original rows, attention counts and next-waiting traversal remain independent. Snoozing changes status without removing the shortcut. Archiving hides the task and its threads, reopening restores their positions, and permanent deletion cascades to the pins.

The SQLite database belongs to one trusted user. A pin references exactly one task or thread. Unique foreign keys prevent duplicates and the integer primary key sets the order. Authenticated edits swap adjacent visible positions in a transaction after checking the expected neighbor. A stale move refreshes the list and asks for a new move. Other failed writes offer Retry. Pin edits invalidate only the pin list across connected clients and never call the turn runner.

### Command palette

In an open conversation, **Sibling threads permission** opens the inspector and focuses the task’s selector without changing its value.

Use **Pin task** or **Unpin task** in a task overview and **Pin thread** or **Unpin thread** in a conversation. These use the same actions as the sidebar. Commands are unavailable for archived targets or while offline or saving.


The send key and next waiting thread shortcut are configurable. By default, ⌘K (Ctrl+K elsewhere) opens a command palette for navigating between tasks and threads and running actions. Use Tab to cycle through filters, arrow keys to select a result, Enter to open it, and Escape to return to the current workspace. Message results open the matching thread and highlight the text.

### Notifications

Users can independently enable in-app and macOS notifications for each event type, including requests for input, CI failures, and PR review comments.

The [notification preferences](settings.md#notifications) apply in a connected browser. A client consumes the shared PR notice lease using the repository, number and event identity for replay protection. Input requests use the execution ticket and approval or the delivery plan version. An atomic IndexedDB insert claims both channels across same-origin tabs before dispatch, including disabled or unavailable channels. A lost acknowledgement retries the lease without alerting again. Only visible tabs consume events. When all tabs are hidden, delivery waits until Spindle becomes visible again. macOS uses browser notifications. Browser suspension may delay delivery. There is no background push service.

The claim favors at-most-once delivery. Closing the tab between claiming and display can lose an alert. Claims last until site data is cleared. When IndexedDB is unavailable, replay protection is limited to the current page. Status rows and approval controls remain independent of alerts.

### Conversation and composer

In the message field, **Shift+Tab** cycles the available Claude modes in picker order, wrapping to the first available choice. New drafts remember the choice with the client and model. Existing threads wait for confirmation and offer Retry on failure. The draft and selection stay in place. Holding the keys or pressing again during a switch does not queue changes. Without an enabled picker, or while editing is blocked, composing text with an IME or using autocomplete, normal keyboard handling applies. The picker and shortcut share the [Claude modes to ignore](settings.md#claude-modes-to-ignore) browser preference. Always include the current mode until a switch succeeds. With one choice, leave Shift+Tab to the browser. In ⌘K, **Change Claude mode** focuses the picker and **Claude modes to ignore** opens the preference.

Long threads scroll inside the conversation. The header and composer stay visible, and the sidebar and inspector scroll independently. This applies in every layout without a preference. Opening and closing Settings preserves the reading position. The existing **Jump to prompt** command (⌘K) moves the conversation without scrolling the page.

When reading earlier messages, **Scroll to bottom** appears above the composer and in the command palette. Both actions return focus to the conversation and resume following replies, including after a history search. While reading, incoming replies preserve the current position. At the bottom the command disappears and the button becomes inactive immediately. The button rises 7 px over 190 ms and fades out over 150 ms on return. System reduced motion removes both transitions without a separate setting.

The composer offers a unified `/` autocomplete menu for the active agent. Each adapter combines dynamically discovered commands or skills with native operations it explicitly supports. The Claude Code adapter reads `slash_commands` from the session initialization event. The Codex adapter calls `skills/list`, refreshes on `skills/changed`, and maps supported commands such as `/compact` to app-server operations.

Show token usage and context window utilization when reported by the agent. Omit cost estimates.

Use native automatic context compaction and offer manual compaction when supported. The [server-wide idle policy](settings.md#idle-context-compaction) also permits one low-priority native request per minute across the server. The runner checks the command catalog and atomically rechecks the same transcript position, policy, spare provider capacity and absence of competing work. A completed ordinary turn needs a current usage reading with a known limit. Skip queued input, approvals, stops, sibling waits and unavailable workspaces. An idle request uses the durable execution and transcript paths, without recording a synthetic prompt in restored provider history. No automatic retries follow a failed or interrupted request.

Codex acknowledgement alone leaves the execution running. Require the matching compaction boundary and successful terminal turn. On restart, reconcile the saved provider and turn IDs or pause for review. Claude requires advertised support, the same session, a compact boundary and successful result. Mark idle completion as automatic, keep earlier messages, and promote queued text only after success.

Users can search conversation text across all tasks. This does not grant agents cross-task access.

Support image and file attachments, `@` repository file references, shared documents, PRs, and same-task thread references. Explicitly referencing a sibling supplies a generated summary and scoped CLI access to further details.

While an agent is working, Enter queues the message for the next turn. With an empty composer, Enter steers the newest queued message into a supported active turn. There is no time limit between presses. The placeholder identifies the current row number after reordering. Codex receives the saved text with its expected turn ID. A rejected message keeps its place. An unconfirmed delivery pauses automatic handoff until reviewed.

Users can edit, delete, or reorder queued messages. They can also select any queued message to steer the active turn. Steering removes that message from the queue. The next turn receives all remaining queued messages together in their displayed order.

Follow [T3 Code’s activity groups](https://github.com/pingdotgg/t3code/blob/main/apps/web/src/components/chat/TimelineWorkGroupRows.tsx). While streaming, keep agent messages visible and group consecutive tool calls into compact, expandable summaries inline. On completion, fold intermediate messages, thinking summaries and calls under “Worked for …” and keep the final reply visible. Show the current action while work is running. Expand a group to inspect individual calls and their results. See the [agent reply streaming spec](agent-integrations.md#agent-reply-streaming).

### Stop active turn

While the selected thread has an active turn, expose **Stop** in the composer and **Stop active turn** in the command palette. Both use the same turn-specific action. Default to Escape and honor shortcut preferences. Open menus, dialogs, pickers and input composition consume Escape first.

Persist the stop request against the exact active turn before asking the provider to cancel. Ignore duplicate or stale requests. Show **Stopping** until execution ends. If the provider fails to respond within a bounded grace period, terminate only the affected execution. Release its slot after confirming termination. Flag uncertain tool outcomes for review. Stopping cannot undo completed side effects.

Keep partial replies, activity and workspace edits. Mark unfinished calls interrupted and show **Stopped by you**. Never replay a user-stopped turn, including after restart. Hold queued messages in order until the user explicitly sends them. Allow a fresh instruction without flushing that queue.

### Code review

At launch, an **Open in VS Code** button opens the selected thread’s workspace root so all furnished repositories are available together. Use VS Code for file browsing and editing.

The built-in diff viewer defaults to **Stacked** with a **Side by side** option. In review mode, a file tree replaces the attention sidebar on the left. It groups changed files by repository and jumps to the selected diff. Switching layouts preserves the comparison, selected file, and inline drafts. Users can send an inline comment immediately to the thread’s agent or save it as a draft and submit several comments together as one review. Both options preserve each comment’s repository, file, and line context.

The default **Unpushed** view includes changes already shared through the local Spindle remote. Before the first GitHub push, show the diff a PR would have against the intended GitHub target branch, starting at its merge base with the local task branch. After the first push, use the last GitHub head as the baseline for subsequent unpushed changes. Users can also view uncommitted changes, all changes relative to each repository’s base branch, or changes since the last agent turn.

Feature 3 models the upstream using the local bare default branch. Turn capture stages every repository before replacing the previous baseline. Review drafts stay bound to the thread, comparison and revision selected at first comment. The server compares that revision again and checks each file, side and line against the diff before starting a turn.

<a id="deferred-scope"></a>

## Post-launch scope

The [post-launch roadmap](roadmap.md#post-launch-roadmap) tracks proposed organization and scheduling tools, historical forks, cross-task sharing, terminals, semantic search, idle compaction and PR screenshots. Each requires its own approval. Existing workspace isolation, user authorization and retention rules continue to apply.

## First end-to-end milestone

See the [technical risk assessment](security-model.md) for local observations, unverified assumptions, and proposed release gates.

Run this scenario on the target Mac for release verification.

Run two real CWD-restricted CLI agents in separate threads of one task. Furnish overlapping repositories on demand, verify local Git operations with the bare store inaccessible, and have both threads push competing commits to the same local branch. Verify the stale push fails, the second thread can fetch, rebase, and retry, and GitHub remains unchanged until explicitly requested. Verify that neither agent can write into its sibling’s workspace through the CLI.

Measure incremental disk use after provisioning, dependency installation, and cleanup. Then exercise delivery with a failed downstream check and verify that resuming skips completed merges.

### Waiting for delivery and task overview

After the last thread settles, a task with open, queued, closed without merge, unverified PR work or outstanding required checks on merged PRs appears once in Delivery. Unverified creation remains visible until reconciliation. An existing external queue can still advance. Settlement and readiness grant no authority to merge. Only the person settling the last thread navigates automatically to the overview. A local-only task stays in Settled.

The task heading, Delivery row and task result in the command palette’s All filter open the overview. Thread results and individual conversations open transcripts without resuming work. The overview shows saved PRs, details, thread states and recent activity from the latest thread activity and most recently observed PR states. Refresh retains saved data on failure. These timestamps describe local observations, not a complete GitHub audit log.

New thread and the overview’s **Add thread to this task** palette action reuse the standard composer with the task preselected. Drafting and cancelling leave placement alone. Sending or explicitly reopening a thread removes the Delivery row while other threads stay settled. Settings → General and the sidebar switch keep the same grouping preference. No delivery-specific preference or shortcut is required.

### Pull request monitoring (5d)

The server batches due, trusted PR node IDs in groups of 25 through read-only gh GraphQL queries. It follows paginated checks, reviews and inline discussions. Before accepting results it verifies the repository, PR number, node and head commit and rejects superseded snapshots. SQLite stores current PR statuses alongside a deduplicated event history. A failure or review comment creates a single notice for channel selection. Polling never enters the execution queue or invokes a write to GitHub. Polling is snapshot-based and cannot guarantee capture of transitions between reads.

Use **Commands → Show task pull requests** in a thread or open the task overview. **Checks failed** and **Review comment left** open choices for the selected PR. Resolve asks for a local fix. Respond asks for a draft reply. Choose an available current thread or a sibling in the same task. Only an explicit send submits work, with normal permissions and queue behavior. See [polling settings](settings.md#github--poll-pull-requests-5d).

### Delivery conversation

The second linked task PR starts a persistent conversation. Open **Delivery plan** from the thread inspector, **Delivery conversation** in the task overview, or **Open delivery** in the command palette. The system owns this transcript separately from implementation threads. A question appears in Waiting even when every thread is settled. Sending an answer resumes review. Once every PR is merged the transcript remains readable. A follow-up resumes delivery.

The oldest task thread's agent reviews saved PR metadata and recent delivery messages outside the workspace. The simulated agent uses explicit requirements in sample titles. Real providers receive task PR identities, titles, branches, heads, targets and states plus recent transcript context. They cannot inspect the checkout. Uncertain ordering calls for a question. Provider errors and invalid proposals block approval and allow retry. Review runs may use provider quota. PR observations follow the existing GitHub refresh preference. CI and review signal changes alone do not trigger planning.

Approval covers the full dependency set for the displayed revision. A changed head pauses approval during reevaluation. The same PR identities and dependency set retain the revision. Different membership or ordering requires fresh approval. Each decision also checks a separate version for concurrent updates. Approval grants no push or merge authority and leaves merge policy unchanged.

### Task deletion

The task overview, its Commands action and the conversation inspector share one confirmation. Cancel preserves the task. The server checks the confirmed thread set and working state before and after stopping idle workspaces. SQLite records the thread IDs, task ID and repository names for cleanup in the same transaction that purges history, results, attachments, documents, delivery records and search entries. Deletion overrides the retention period. Neither deletion nor retry changes Settings or adds a shortcut.

After commit, cleanup removes workspaces and turn caches, the exact task namespace and each thread’s recovery ref in its repositories. It never prunes Git objects or modifies GitHub. A failed cleanup stays visible for retry and replays on startup. Each thread’s cleanup record disappears only after its local work finishes. This is logical deletion, not secure erasure of disk blocks, backups or independent copies.

### Return-to-thread recap

The web client tracks departure per thread in tab session storage and compares return time with the later of departure and latest turn completion. It waits for history and suppresses automatic reminders during active work. A local dismissal stores only the prompt position per thread. The two [General preferences](settings.md#recap-on-return) use the shared browser preference store. Commands offers the preference and a manual recap in the open conversation.

The conversation view extracts text from visible prompts and answers, excluding tool activity, drafts and internal prompts. It displays an explicit Next or Next step label when present. A changed history cursor invalidates the card. Retry uses normal authorized history reads. No recap is persisted or sent to a provider, no events are appended and idle compaction operates independently.
