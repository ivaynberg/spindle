# Security model

Spindle is intended for a single trusted user. See [private reporting](../SECURITY.md), [browser authorization](architecture.md#local-browser-access) and [workspace permissions](architecture.md#cli-and-server-boundary). The server owns repository access and delivery decisions. A thread directory alone cannot confine an agent.

The release target is a Mac with existing hardened sandbox policies. Keep these policies intact. The observations below describe a development machine. The [release checklist](release-checklist.md) requires separate checks on the target machine.

## Development Mac evidence

The [repeatable local probe](probes/local.py) uses disposable fixtures on macOS arm64 with Git 2.50.1 and Codex CLI 0.178.0. Run `python3 docs/probes/local.py` from a short checkout path outside the system temporary directory. It requires Python 3, Git and the macOS command-line compiler for the socket test. It creates a temporary directory under the working directory, uses an isolated home and local Git remotes, and cleans up on exit. No agent turns, credentials, GitHub writes or real task data are needed.

### Native sandbox and socket

| Codex sandbox configuration | Read sibling fixture | Write outside | Write nested Git metadata | Connect to socket |
| --- | --- | --- | --- | --- |
| Built-in `:workspace` | Allowed | Denied | Allowed | Denied |
| Restricted project reads | Denied | Denied | Allowed | Denied |
| Restricted with a profile socket entry | Denied | Denied | Allowed | Denied |
| Restricted with explicit sandbox command socket allowance | Denied | Denied | Allowed | Allowed |

All four allowed a normal workspace write. The unsandboxed client connected successfully. The restricted fixture grants minimal system reads and workspace writes. The profile socket entry alone did not work in this test. The successful variant used the sandbox test command’s explicit socket flag. **This is not proof that an app-server session can use that configuration.** The probe tests a shell and a compiled client, not the full CLI, provider-specific tools, or agent-generated actions. An earlier fixture beneath the system temp directory also allowed sibling reads under the restricted profile. Keep production workspaces out of shared temp roots and test the actual installation path. See [Codex permission profiles](https://learn.chatgpt.com/docs/permissions).

The installed app-server schema contains `thread/resume`, `thread/fork`, `turn/steer`, `thread/compact/start`, and `skills/list`. Schema presence does not establish behavior, especially during interruption. Claude Code was unavailable on PATH. Its [sandbox documentation](https://code.claude.com/docs/en/sandboxing) describes broader default reads and separate permissions for built-in file tools. A shell-only test is insufficient for Claude Code.

### Git and storage

- **Concurrent work passed in a local fixture.** Two independent clones published competing commits. Git rejected the stale push. Fetch, rebase and retry preserved both changes. The fixture used direct local Git transport. The proposed authenticated remote helper remains untested.
- **Recovery passed in a local fixture.** A private ref kept the first published revision available after deleting the branch and running garbage collection. A fresh clone restored that exact revision. A SHA stored only in SQLite would not guarantee this.
- **Isolation has a known limit.** A local clone and the bare store shared an object inode. A synthetic commit reachable only through another task’s private ref was readable by object ID in the clone. No shared object was modified. Task ownership can restrict pushes but cannot guarantee confidentiality between tasks sharing this object store. See [Git local cloning](https://git-scm.com/docs/git-clone).
- **A long socket path failed.** The nested test path with two UUID-sized components produced `AF_UNIX path too long`. Use short workspace directory keys, resolve the absolute path, and check its encoded length before launching an agent. Include long home paths and non-ASCII names in tests.

## Release gates

Priority reflects the impact of failure and whether Spindle can recover. A gate applies before enabling the affected capability. None of these gates requires a change to the product’s chosen stack.

### Critical — workspace access and authority

**1. Compatibility with hardened sandboxes on macOS.** A provider that can read sibling files violates the workspace rule. A provider unable to use the socket cannot furnish repositories or coordinate with siblings.

- Test actual Codex app-server and Claude Code stream-JSON sessions under the chosen native permissions. Check file tools and shell commands separately against harmless workspace, sibling and outside fixtures. Test symlinks, a new clone added after launch, Git commits, socket access and session resumption. Allow only the intended thread’s socket. Distinguish essential runtime reads from access to user data.
- Pass when each provider can use its own files and authorized CLI operations while sibling and unrelated user files remain inaccessible. If a configuration fails, report that provider as incompatible before giving it real work. Do not silently broaden permissions. Keep first-run checks quiet when another supported agent is available.

**2. User approval and task boundaries.** The user authorizes GitHub pushes, PR dependencies and merge policy. A localhost service or a socket inside a writable workspace cannot establish user authority by location alone.

- Separate authenticated user operations from agent operations. Check browser origins, including WebSocket upgrades. Bind agent requests to server-side session, task, repository and branch records. Prevent repository hooks and configuration from running with server credentials. Test that a second task cannot publish to the first task’s branch or approve its delivery. Reject unauthorized updates to every ref in a multi-ref push.
- Pass when negative tests leave the target refs and approval records unchanged. Check whether agent processes already have independent GitHub access without printing credentials. Spindle can enforce its own paths only. If the native environment grants independent access, document that limitation before claiming enforceable push approval.

**3. Shared objects, settlement and data loss.** A clean checkout can contain unpublished branches, stashes or other local-only work. A workspace may change between inspection and deletion.

- Verify publication by commit reachability from the correct task’s retained refs. Pin each recorded restore SHA. Quiesce writers and recheck after confirmation. Inspect all clones, untracked files, ignored user work and files outside clones. If state changed, invalidate the confirmation. Keep the workspace on inspection or persistence failure. Retain task branches through settlement and archival.
- Pass when cancellation, a failure midway through cleanup, a concurrent edit and a machine restart never lose unconfirmed work. Reopen the recorded revision after branch advance and garbage collection. Verify that a fork cannot mutate its source. Keep hardlinks limited to trusted local work. If cross-task object secrecy or tamper-proof isolation becomes mandatory, revisit the storage decision.

### High — synchronization, recovery and delivery

**4. Git bridge correctness.** Run the competing-push test through the real remote helper and socket, including a same-line conflict and a concurrent bare-store refresh. Serialize maintenance against local cloning. Test branch ownership when two tasks use identical branch names. Pass when one stale writer reconciles locally, no sibling checkout changes, and GitHub receives no push. Fail safely on a disconnected helper or partially furnished clone.

**5. Restart and queue semantics.** The process can die after a side effect but before recording success. Persist operation IDs, expected state and outcomes. Reconcile uncertain operations before retrying. Test live provider interruption, invalid resume IDs, fallback context, double-Enter steering, and a queued batch during restart. Pass when there is at most one session per thread, each message is delivered once or explicitly marked uncertain, and approvals survive restart. An ambiguous external action must pause for reconciliation.

**6. Delivery races.** A CI result may belong to a prior head. A queued merge can fail later. Check the current repository, base, head SHA, required reviews, checks and graph revision before acting. Use [GitHub CLI head matching](https://cli.github.com/manual/gh_pr_merge) and verify actual merge state before releasing dependents. Treat external package publication and deployment as separate gates. No automatic push, including after downstream edits.

Test a diamond graph with one failed branch, changed head, merged sibling, closed PR, rate limit and restart. Pass when only eligible independent work proceeds, failed CI produces a notification, and already merged PRs are skipped. Require fresh plan approval after material graph or policy changes. Never simulate rollback of an actual merge.

**7. Cross-thread coordination.** Provider slot exhaustion can look like a stalled agent. Test one slot per provider, competing user work, circular waits, restart during a question, and a late reply after the 15-minute default timeout. Pass when a waiting sender releases its slot, no thread runs twice, priority aging allows progress, and snoozed recipients keep their wake time. For documents, race two writes against the same version. Exactly one must succeed. Preserve the rejected draft and deliver update notices only to readers.

### Moderate — operational quality

**8. Storage growth and sensitive history.** Measure physical disk growth after repeated provisioning, installation, builds, repacks, forks, and settlement. Hardlinks save Git-object space but do not deduplicate working files or dependencies. Verify expired tool results leave search indexes and deleted tasks disappear from search. Avoid storing secrets from command output. Check retention of attachment data and provider-owned sessions separately.

**9. Review fidelity.** Test the first-push merge-base comparison, subsequent GitHub-head comparisons, local-only commits, renames, binary files, and an externally advanced branch. Record a stable diff baseline for a turn independently of settlement recovery. Pass when a line comment remains associated with the reviewed revision or is flagged stale. Distinguish a stale upstream cache from a verified empty diff.
