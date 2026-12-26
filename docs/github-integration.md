# GitHub integration

Install Git and the GitHub CLI on the server and sign in with `gh auth login`. In **Settings → GitHub**, add only [trusted owners](settings.md#github--trusted-owners). Without an owner, discovery stays local. Removing an owner keeps existing local clones.

## Repository selection

Above the composer, **Repositories** shows managed local matches immediately and searches GitHub owners configured in Settings → GitHub. **Local** uses the existing copy even offline. **GitHub · Will clone** downloads through the central store only after Send and an access check. Searching, selecting and canceling never clone. Pick any number of repositories. Arrow keys and Enter select without sending. Escape closes the list. Use the remove buttons to change the selection. Send with no repositories to start immediately. If preparation stops, check GitHub access, connectivity or the local clone and choose **Retry checkout**, or remove the failed choice and continue. The same thread keeps its prepared worktrees and waits to send the first message.

## Review changes

Open **Review changes** in the Inspector and choose **Unpushed**. Each repository shows the task branch and both commits. Expand **Commit details** for full SHAs. The patch includes current workspace edits and commits already shared inside Spindle. The separate Push view remains limited to the shared commit.

Before a GitHub branch exists, Spindle fetches the intended target (the repository default branch) and starts at its merge base with the checkout. Once the branch exists, it compares directly with the observed GitHub head. Refresh after a push or local change. A review read never publishes, confirms a pending transfer or issues a push token.

Offline, cached data carries a stale warning. If a previously observed branch disappears, the last known GitHub head stays visible and stale until the branch is restored. With no trusted source or cached baseline, use another comparison or restore access and refresh. Sending checks every repository again. A draft pins the original comparison, including the local tree, branch, GitHub identity and baseline. Reconnect with a cached draft to verify the same revision. If it changed, copy your notes, cancel the open comment, remove saved drafts and refresh.

## Push a shared commit

Use **Push** under one worktree in the Inspector. A thread must first publish to the shared Spindle branch. Only the task-owned shared commit is eligible. The server ignores the current worktree, its Git remotes and uncommitted edits. The owner must be trusted in Settings and the server must be signed in through gh.

Check the repository, GitHub branch, full commit and changed files. The first comparison starts at the merge base with the GitHub default branch. Subsequent comparisons start at the live destination head. A cached comparison is marked stale and cannot authorize a transfer. Select lines to comment and **Send review** to return directly to the thread without publishing. Refresh and review again after the agent shares a revision.

**Push to GitHub** confirms a single transfer. The server consumes the review token, checks task membership, trust, repository identity, branch and commit again under the same repository lock used by local Git, and records the attempt before invoking Git. A lease restricts the operation to the observed destination, including absence on creation. For an existing ref the server requires ancestry before applying the lease. Divergence requires local reconciliation. Git cannot update tags or sibling branches through this action.

If a response is lost, use **Check GitHub** or reopen the worktree's push view. The server reads the destination and compares the pending SHA. It never retries a transfer in recovery. If the destination differs, inspect the current diff and authorize any new request separately. Review tokens expire after ten minutes or server restart. Local publication, settlement and startup never invoke the external transfer.

## Task pull requests

Use **Commands → Show task pull requests** from a thread or scroll to **Pull requests** in the inspector. The history belongs to the parent task. Expand a row to see its branch, target, commit and follow-up relationships. Refresh reads GitHub through gh. Saved history remains available when the provider cannot be reached.

- **Link existing** looks up a PR by task repository and number. Confirm the returned title and state. Linking the same identity again updates its snapshot.
- **Create PR** beside a worktree opens a comparison against the GitHub default branch. Review the shared commit. PR details drafts a title and Markdown description from up to 64,000 characters of the diff using the thread provider. Review or replace that text. **Push and create PR** explicitly authorizes the reviewed transfer and creation. When the commit is already on GitHub, **Create PR** skips the transfer. Empty changes cannot be submitted.
- **Create follow-up** on a merged PR uses a different shared branch in the same repository. The old entry remains in history. The new entry carries its parent number.
- Type **@** in a sibling and search for the PR number or title. Each selection keeps the repository and number. The server resolves it against the sending thread’s task before including the state, branch, SHA and URL in context.

## Recovery and identity

The server checks membership and trusted ownership under the repository lock. A SQLite reservation precedes the GitHub mutation. Successful responses supply the PR identity directly. If the response is lost, close review and choose **Reconnect**. Recovery checks the repository node, source branch, target and reviewed commit. It never replays creation. A missing or ambiguous match leaves the branch pending. Check GitHub before proceeding. A head change during a lost response may require manual investigation. Branch lookup examines the 50 most recent matching PRs. Refresh preserves the original parent and rejects a changed PR node. Queued means GitHub reported a merge queue entry. Linking a pull request does not authorize a merge.

## Monitor and deliver

Use [polling preferences](settings.md#github--poll-pull-requests-5d) to control refreshes. The task overview shows saved state, including unresolved creations. Check the live head, review status and required checks before acting. A queued merge is still outstanding.

Review the [delivery plan](architecture.md#delivery-across-repositories) and dependencies before approving. Confirm each merge individually unless you explicitly enable automatic merges and approve the plan. Changing policy clears approval. Stopping automatic merges cannot cancel a request already submitted. Check GitHub before retrying an uncertain operation. Plan approval never authorizes a push.

Window screenshots are [planned](roadmap.md#5f-window-screenshots-for-pull-requests). Use [local fixtures](testing.md) for contributing and testing.
