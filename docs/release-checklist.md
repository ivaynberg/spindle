# Release checklist

**Status — pending.** The [roadmap](roadmap.md) tracks window screenshots as post-launch work. Live release verification remains pending. Record the candidate revision, environment, commands, results and remaining risks. Use synthetic data. Never include credentials, browser links or private repository identities.

## Exit checks

- [ ] From a fresh checkout on the target Mac, run [automated checks](testing.md). Repeat with a copy of an older database and verify migration, drafts, saved history, recovery after interruption and cleanup.
- [ ] Test Codex and Claude Code independently under existing policy. Record versions. Verify both shell and built-in file tools can access their own workspace and cannot access sibling or unrelated projects. Check short, long and non-ASCII paths, socket access, nested commits, helper fetch and push, and resume after restart.
- [ ] Run the [end-to-end scenario](architecture.md#first-end-to-end-milestone). Measure storage before and after provisioning, installation and cleanup. Exercise failed checks and interrupted delivery. Real pushes and merges require explicit authorization for the test repositories.
- [ ] Attach evidence for every [risk](security-model.md#release-gates) below. Block affected features on failure. Do not weaken policy, change transports silently or drop a provider.
- [ ] Complete the [four specialist reviews](reviews.md) and record the final revision, rechecks and outstanding decisions in the [ledger](reviews.md#feature-review-ledger).

## Preview review follow-up

These items came from the local source and simulated browser review. Keep the current release decision pending.

- [ ] Verify both clients under the target policy with the [minimum environment](settings.md#agent-environment-variables). Check which additional names are needed and verify local sign-ins separately. Automated filtering checks use synthetic variables only.
- [ ] Test the [Codex profile](../packages/agent-codex/index.ts) and [Claude modes](../packages/agent-claude/index.ts) separately. Record the limits of each platform, including how untrusted repository instructions and file tools are handled.
- [ ] Show the persistent client choice, provider usage, extra title request and permission details before a live send. Verify the Inspector no longer says Ready when the composer blocks an unavailable client.
- [ ] Verify the GitHub owner editor remains discoverable in dark mode at 125% zoom.
- [ ] Recheck the distinction between preview, reconciliation and transfer in [GitHub publication](../packages/github-push/index.ts). Preserve the single-use confirmation, destination lease and uncertain-response recovery if refactoring.
- [ ] Confirm a private reporting route and a moderation contact before inviting public reports. Test hosted verification separately after publication is authorized.

## Risk coverage

Numbers refer to the [risk assessment](security-model.md#release-gates). Each row identifies where to collect evidence.

| Risks | Feature | Evidence to retain |
| --- | --- | --- |
| 1. Confinement and IPC | 1–2 | Provider versions and per-operation results in the target macOS environment |
| 2. User and task authority | 1, 2, 4f, 5a, 6a–6e | Denied requests with unchanged refs, approvals and GitHub state |
| 3. Shared objects and data loss | 2–3 | Restore SHAs, cleanup failure results and hardlink limitations |
| 4. Git bridge | 2, 4a–4b | Conflict, concurrent clone, stale push and disconnect outcomes |
| 5. Restart and queues | 1, 4e–4j, 4o, 6c–6e | Session recovery and deduplication results after interruption |
| 6. Delivery races | 5a–5e, 6a–6f | Head checks, gate transitions and recovery log for the diamond graph |
| 7. Coordination | 4c–4h | Slot release, timeout, cycle and concurrent document test outcomes |
| 8. Storage and sensitive history | 2, 3, 7c, 7f–7h | Disk measurements and retention, redaction and deletion checks |
| 9. Review fidelity | 3, 5b | Baseline SHAs and stale-comment results across four comparisons |

## macOS socket recheck


On the development Mac, Codex 0.178.0 returned EPERM on connect with the previous default settings. A host-side check against the same live socket succeeded. The updated adapter launches one app-server per workspace with an explicit permission profile for start and resume. It requests minimal system reads, read access to the runtime executables, system OpenSSL configuration and Apple command line tools, and workspace access. It uses the experimental managed network proxy with an empty domain allowlist and a single Unix socket rule for the resolved workspace’s `.s`. The proxy flag is essential. Enabling network without the proxy also allowed unrelated sockets and TCP in the disposable test. The adapter checks for the proxy and restricted parent access before starting a turn. No user config files are modified.

Run `SPINDLE_SOCKET_TEST=1 yarn vitest run packages/agent-codex` on macOS to exercise the installed app-server without a model turn. The probe connected to the allowed Unix socket, while a second socket, direct loopback TCP and reading a sibling file returned EPERM. A separate HTTPS request to a reserved invalid domain returned a proxy allowlist denial. A live model turn in a disposable workspace succeeded with `spindle task show` and reached the repository catalog. On both start and resume, `spindle repo furnish demo/unregistered` produced the catalog error in the UI. No checkout was added.

These results cover the development Mac only. Repeat these checks in the target macOS environment, including provider file tools and local fetch and push, before using it for real tasks. Managed policy can restrict access further.
