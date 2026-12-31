# Feature reviews

Every implementation feature, including launch readiness, ends with four specialist reviews of the same working build. The UX expert, graphic designer, software architect, and code complexity reviewer each produce a separate assessment. The implementation author coordinates fixes. Automated checks supply evidence for the reviewers.

## Review procedure

After the user confirms the [feature walkthrough](../AGENTS.md#feature-workflow) and the implementation pass and exit checks finish, launch all four review agents without waiting for a separate review request. Give each reviewer the confirmed walkthrough alongside the candidate. Compare the working behavior with the walkthrough and report any deviations.

1. Identify the feature, base revision, candidate revision, and affected packages. For uncommitted work, record a reproducible diff or snapshot identifier. Include the feature exit checks, known limitations, and instructions for running the candidate with safe sample data.
2. Each reviewer examines the implementation independently before comparing findings. For the two design reviews, provide a running desktop build with reproducible states. Both reviewers should interact with it. Capture the relevant screens in both themes. Distinguish simulated interactions from live integrations.
3. Exercise the feature scenarios below and repeat at least one earlier core workflow to find regressions. When a change has no new screen, inspect its effect on existing interactions, CLI output, latency, errors, and recovery. Record evidence for any area that could not be exercised.
4. Write one report per role under `docs/reviews/phase-N/` using the [report template](#report-template). Use `ux.md`, `graphic-design.md`, `architecture.md`, and `complexity.md`. Keep screenshots and reproduction notes free of credentials and private repository content. Review PNGs are archived separately and ignored by Git. Cite their relative filenames in backticks so published reports remain readable without the archive.
5. Reconcile overlapping findings without losing disagreements. Assign severity, owner, disposition, and a verification step. Make fixes, add regression coverage, and have the relevant reviewers recheck the affected paths on the final candidate. Reopen any other review whose evidence a fix invalidated.
6. Record completion in the [feature ledger](#feature-review-ledger) with links to reports and the final revision. A missing reviewer or untested critical workflow stays pending. A prototype walkthrough is useful evidence for design intent but cannot close an implementation review.

## Settings and command palette

For every feature, each specialist must assess the Settings and command palette decisions separately, including the rationale for leaving either unchanged. Record evidence and gaps for both. Check the confirmed walkthrough, implementation and tests from your perspective.

- UX checks discoverability, saved preferences, keyboard access and focus restoration.
- Graphic design checks placement, labels, shortcuts and disabled states in both themes.
- Architecture checks preference scope and persistence, action context, authorization and confirmation parity across entry points.
- Complexity checks for duplicated defaults, action handlers, availability rules and shortcut handling.

## What each reviewer examines

### UX expert

- Walk a first-time user and a returning user through the primary task. Record where intent, current state, next action, or outcome becomes unclear. Include a failed action and recovery.
- Check keyboard-only use, focus order and restoration, accessible names, screen reader announcements, discoverability, disabled controls, and interruptible work. Inspect loading, empty, offline, error, and success states where applicable.
- Verify that a single conversation stays simple as repositories, sibling threads, approvals, and outstanding delivery appear. Check whether the user can tell what needs attention and what will happen to their work.
- Report the observed path, friction, consequence, and a concrete improvement. Separate expert judgment from evidence gathered with actual users.

### Graphic designer

- Review the full composition at laptop and large desktop sizes, in light and dark themes, at normal and enlarged text sizes. Suggested baseline widths are 1280, 1440, and 1920 pixels. Inspect dense data, long names, and near-empty screens.
- Examine hierarchy, type scale, alignment, spacing rhythm, panel proportions, icon clarity, contrast, focus visibility, status distinctions without color, and consistency with the selected [conversation layout](architecture.md#conversation-and-composer) in the current app and the confirmed walkthrough.
- Compare normal, hover, focus, selected, disabled, loading, warning, and failure states. Check streaming content, motion, clipping, overflow, and layout shifts. Identify recurring defects that belong in shared styles or components.
- Include annotated evidence or precise screenshot references, the visual change sought, and before-and-after comparisons for fixes.

### Software architect

- Trace at least one complete request and one failure path across UI, CLI, server, provider, storage, and external boundaries as applicable. Check the [architecture](architecture.md) and [technical risks](security-model.md) against actual behavior.
- Compare the workspace dependency graph and public exports with the previous feature. Examine ownership, cycles, hidden dependencies, browser/server separation, and whether the smallest useful package can be tested independently.
- Inspect authorization, concurrency, data ownership, migrations, recovery, failure isolation, stale events, and external side effects. Verify that local publication and GitHub authority remain distinct.
- Identify deviations with file references, consequences, alternatives, and a recommended decision. Update the architecture when a change is accepted.

### Code complexity reviewer

- Review the changed code and its callers. Trace the most complicated user action from entry to result. Identify branching, repeated conditionals, mutable state, nested async work, implicit ordering, duplicated rules, and difficult error recovery.
- Compare complexity hotspots with the previous feature using available metrics such as cyclomatic complexity, nesting, dependency fan-out, public API size, and test setup cost. Feature 1 establishes the baseline. Treat metrics as leads for inspection.
- Look for both oversized modules and excessive decomposition. Flag forwarding packages, unnecessary abstractions, chains of pass-through calls, and features that require coordinated edits across unrelated packages.
- Recommend specific splits, merges, deletions, or simpler control flow. Show how behavior will be preserved and which tests establish it. Include a before-and-after trace for material refactors.

<a id="phase-specific-scenarios"></a>

## Feature-specific scenarios

Each row supplements the full criteria and the corresponding [roadmap milestone](roadmap.md#milestones). Use the full feature ID for reports, for example `docs/reviews/phase-4c/`. Review each lettered feature independently.

| Feature | UX expert | Graphic designer | Software architect | Code complexity reviewer |
| --- | --- | --- | --- | --- |
| 1 | First message, reconnect, resume failure | Single-thread hierarchy and streamed activity | Session identity, provider boundaries, SQLite replay | Event normalization, duplicate handling, adapter branching |
| 2 | Furnish a second repo, add a sibling, resolve a rejected push | Flat-to-grouped transition, long paths and branch labels | Socket authority, branch ownership, clone isolation | Provisioning rollback, helper protocol and error paths |
| 3 | Cancel discard, fork, restore, resolve stale review | Destructive dialogs, diff alignment, keyboard focus | Restore refs, cleanup ordering, fork isolation | Lifecycle transitions, comparison modes and draft state |
| N1 | Switch clients and recover from unavailable models | Focus and dependent choices | Provider capabilities and persisted identity | Stale lookups and defaults |
| N2 | Rename during generation | Provisional and long titles | Persistence and edit precedence | Retry and fallback paths |
| N3 | Create, select, clear and reopen | Group hierarchy and creation cues | Task identity and reopening | Draft transitions and duplicate submits |
| N4 | Select several and recover partial failure | Chips and progress at narrow widths | Checkout isolation and launch ordering | Retry reuse |
| N5 | Mix sources and recover lost access | Source labels and ambiguous names | Trusted owners and access checks | Deduplication and shared provisioning |
| 4a | Open a busy task | Stable selection | Query scope and registration | Lookup fan-out |
| 4b | Retry after disconnect | CLI error clarity | Frame integrity | Parser state |
| 4c | Resolve a stale edit | Conflict output | Snapshot and scope | Version checks |
| 4d | Discover an update | Update placement | Subscription ownership | Boundary handling |
| 4e | Locate queued work | Capacity versus attention | Restart and leases | Priority rules |
| 4f | Approve a batch | Assignment hierarchy | Policy and replay | Batch creation |
| 4g | Identify the sender | Message density | Recipient scope | Delivery deduplication |
| 4h | Recover a blocked exchange | Working and wait indicators | Wait persistence | Cycles and races |
| 4i | Edit by keyboard | Queue order and focus | Turn ownership | Queue mutations |
| 4j | Recover rejected input | Steer feedback | Turn identity | Key timing |
| 4k | Remove and retry | Preview overflow | File access | Attachment lifetime |
| 4l | Disambiguate results | Reference labels | Summary scope | Resolver branching |
| 4m | Find a command | Menu states | Adapter capabilities | Command mapping |
| 4n | Recover compaction | Usage readability | Provider history | Capability checks |
| 4o | Stop, resume and release held messages | Stop, stopping and stopped states | Turn identity, process isolation and restart safety | Cancellation races and queue transitions |
| 5a | Confirm destination | Local and remote labels | Push authority | Reconciliation |
| 5b | Identify the baseline | Stale diff labels | Ref freshness | Baseline selection |
| 5c | Find a follow-up | Dense PR lists | Repository identity | PR state mapping |
| 5d | Understand a failure | Review notices | Event provenance | Deduplication |
| 5e | Locate pending delivery | Sidebar hierarchy | Task projection | Grouping rules |
| 6a | Inspect proposed edges | Graph overflow | Approval revision | Cycle detection |
| 6b | Explain a blocker | Readiness cues | Gate freshness | Gate evaluation |
| 6c | Confirm and recover | Pending state | Head and retry safety | Attempt lifecycle |
| 6d | Choose recovery | Paused branches | Graph revision | Recovery paths |
| 6e | Change policy | Automation indicator | Authority on restart | Shared merge path |
| 6f | Find reopened work | Completion transitions | State derivation | Transition rules |
| 7a | Find overrides | Form hierarchy | Preference scope | Default resolution |
| 7b | Start with one agent | Empty states | Discovery boundaries | Failure handling |
| 7c | Find a past message | Highlights and snippets | Index scope | Result mapping |
| 7d | Keyboard navigation | Selection contrast | Action authority | Shortcut routing |
| 7e | Manage permissions | Channel controls | Event isolation | Dispatch rules |
| 7f | Understand expiry | Missing result state | Retention boundaries | Cleanup retries |
| 7g | Restore from history | Archived results | Timer validity | Reopen handling |
| 7h | Confirm scope | Loss warning | Ownership and refs | Cleanup recovery |
| 5f | Select the intended window and recover denied access | Capture preview and PR image legibility | Window identity, thread authority and image visibility | Attachment reuse and retry-safe body edits |
| 8a | Pin and unpin | Pinned hierarchy | Identity and cleanup | Ordering |
| 8b | Rename and filter | Tag overflow | Join integrity | Normalization |
| 8c | Recover hidden work | Filter visibility | Ownership | Projection reuse |
| 8d | Preview substitutions | Parameter errors | Policy isolation | Draft reuse |
| 8e | Resolve duplicates | Source identity | Trust checks | Import mapping |
| 8f | Review next run | Time zone clarity | Atomic claim | Restart paths |
| 8g | Preview skipped runs | Calendar legibility | Occurrence keys | Rule expansion |
| 9a | Explain exclusions | Coverage indicators | Crash consistency | Retention cleanup |
| 9b | Choose a boundary | Missing snapshot warning | History cutoff | Restore rollback |
| 9c | Understand blockers | Before and after | Scope transfer | Rollback |
| 9d | Review disclosure | Scope labels | Revocation | Grant checks |
| 9e | Manage visibility | Audience labels | Metadata isolation | Scoped queries |
| 10a | Select correct path | Disabled states | Path safety | Launcher reuse |
| 10b | Reconnect and close | Focus and resize | Host privileges | Backpressure |
| 10c | Compare results | Match attribution | Local data lifecycle | Index rebuild |
| 10d | Explain automatic action | Progress and failure | Provider identity | Scheduling races |
| 10e | Install, relaunch and reconnect | Dock icon and standalone layout | Cache isolation and loopback access | Update and retry lifecycle |

## Completion policy

The following severity policy is proposed for consistent triage.

- **Blocker** means work can be lost, authority can be violated, or a required workflow cannot complete. Resolve and verify before closing the feature.
- **Major** means significant user friction, inaccessible core behavior, an architectural violation, or complexity that makes a critical path unsafe to change. Fix and recheck, or record explicit user acceptance of the residual risk.
- **Minor** means bounded friction or maintainability debt. Fix it or record an owner and target feature.

All four reviewers must record a verdict with evidence, including when they found no defects. Mark a feature complete only after its exit checks and the four reviews are satisfied. Keep further independent development possible while a review is pending. No reviewer can waive the user's product or safety constraints.

## Report template


- Reviewer and role
- Date, base revision, candidate revision, and final revision
- Build, environment, changed packages, and relevant feature exit checks
- Verdict — Pending / Changes required / Passed

### Scope and evidence

List the workflows, screens or code paths examined. Include earlier workflows rechecked, variants covered, supporting artifacts, and any simulated or untested behavior. Apply the corresponding [specialist criteria](reviews.md).

### Integration checks

- **Settings** — State whether the decision is justified, what you verified and any gaps.
- **Command palette (⌘K)** — State whether the decision is justified, what you verified and any gaps.

### Findings

Repeat for each finding. If none, describe the evidence supporting that conclusion.

| Field | Record |
| --- | --- |
| ID and severity | Stable identifier and impact |
| Evidence | Reproduction steps, screenshot, trace, or source location |
| Expected and observed | What should happen and what happened |
| Consequence | Effect on users, correctness, or maintenance |
| Recommendation | Specific change and alternatives where relevant |
| Disposition | Owner, resolution or reason for deferral, target feature |
| Verification | Test or inspection, outcome, reviewer, and revision |

### Recheck and residual risks

Record which findings were rechecked, any regressions, outstanding limitations, and the final verdict. Link any explicit acceptance of a major residual risk.

## Feature review ledger

Historical verdicts and revision IDs refer to the original development history. The detailed reports, evidence and walkthroughs are archived separately. For new features, link each verdict to its report and record the reviewed revision. Keep outstanding assessments pending.

| Feature | UX expert | Graphic designer | Software architect | Code complexity reviewer | Final revision |
| --- | --- | --- | --- | --- | --- |
| Sibling threads permission in the inspector | [Passed](reviews/phase-sibling-policy/ux.md) | [Passed](reviews/phase-sibling-policy/graphic-design.md) | [Passed](reviews/phase-sibling-policy/architecture.md) | [Passed](reviews/phase-sibling-policy/complexity.md) | Diff `fa5692c1` on `df86c04` |
| Composer Shift+Tab | [Passed after recheck](reviews/phase-mode-shortcut/ux.md) | [Passed](reviews/phase-mode-shortcut/graphic-design.md) | [Passed](reviews/phase-mode-shortcut/architecture.md) | [Passed](reviews/phase-mode-shortcut/complexity.md) | Diff `17138bab` on `df86c04` |
| Claude modes to ignore | [Passed](reviews/phase-ignore-modes/ux.md) | [Passed](reviews/phase-ignore-modes/graphic-design.md) | [Passed](reviews/phase-ignore-modes/architecture.md) | [Passed](reviews/phase-ignore-modes/complexity.md) | `347af59` on `619f506` |
| Agent repository furnishing and CLI help | [Passed](reviews/phase-furnish/ux.md) | [Passed](reviews/phase-furnish/graphic-design.md) | [Passed](reviews/phase-furnish/architecture.md) | [Passed](reviews/phase-furnish/complexity.md) | Diff `fb98780f` on `df86c04` |
| Shared automatic title | [Passed](reviews/phase-shared-title/ux.md) | [Passed](reviews/phase-shared-title/graphic-design.md) | [Passed](reviews/phase-shared-title/architecture.md) | [Passed](reviews/phase-shared-title/complexity.md) | Diff `d8b7b11f` on `71d7d85` |
| Return-to-thread recap | [Passed](reviews/phase-recap/ux.md) | [Passed](reviews/phase-recap/graphic-design.md) | [Passed](reviews/phase-recap/architecture.md) | [Passed](reviews/phase-recap/complexity.md) | `0f1c0de` (tree `ef8c755f`), integrated in `a6cbc7f` |
| Animated scroll to bottom | [Passed](reviews/phase-scroll-to-bottom/ux.md) | [Passed](reviews/phase-scroll-to-bottom/graphic-design.md) | [Passed](reviews/phase-scroll-to-bottom/architecture.md) | [Passed](reviews/phase-scroll-to-bottom/complexity.md) | Diff `cff8b61f` on `e8d634d` |
| Conversation scrolling | [Passed](reviews/phase-conversation-scroll/ux.md) | [Passed](reviews/phase-conversation-scroll/graphic-design.md) | [Passed](reviews/phase-conversation-scroll/architecture.md) | [Passed](reviews/phase-conversation-scroll/complexity.md) | Diff `28a36ca4` on `e8d634d` |
| Agent environment variables | [Passed](reviews/phase-environment/ux.md) | [Passed](reviews/phase-environment/graphic-design.md) | [Passed](reviews/phase-environment/architecture.md) | [Passed](reviews/phase-environment/complexity.md) | Tree `d99adf5` |
| Task badges | Passed | Passed | Passed | Passed | `be82c70` |
| Thread status | Passed after recheck | Passed after recheck | Passed | Passed | `3fd062b` · test measurement `3f24e45` |
| Claude modes | Passed | Passed | Passed after recheck | Passed | `ea73ea6` · test locator `4982c2b` |
| 1 | Passed | Passed | Passed | Passed | Candidate `f687a7ef` |
| 2 | Passed | Passed | Passed | Passed | `ce541c98` |
| 3 | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | `40fb7c79` |
| N1 | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | Tree `274c52c2` |
| N2 | Passed | Passed after fixes | Passed | Passed | Tree `c6c7a885` |
| N3 | Passed after fixes | Passed after fixes | Passed | Passed after fixes | Tree `d1955b80` |
| N4 | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | Tree `ec548fb9` |
| Settings icon | Passed | Passed | Passed | Passed | Diff `ae348e8c` on `2193a4a` |
| N5 | Passed after fixes | Passed after fixes | Passed after fixes | Passed | Tree `91b68502` |
| 4a | Passed | Passed | Passed | Passed | Tree `5422ed0b` |
| 4b | Passed | Passed | Passed | Passed | Tree `d19b0ac8` |
| 4c | Passed after fixes | Passed after fixes | Passed after fixes | Passed | Tree `e63bf480` |
| 4d | Passed | Passed | Passed | Passed | Verified `199f973` |
| 4e | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | Tree `8dbe72c1` |
| 4f | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | Tree `330a8bec` |
| 4g | Passed | Passed after test fix | Passed | Passed | Tree `6e61d56c` |
| 4h | Passed | Passed | Passed | Passed | Tree `798a4018` |
| 4i | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | Tree `362e8d8e` |
| 4j | Passed after fix | Passed | Passed | Passed | Verified `f917a98` |
| 4k | Passed after fixes | Passed after fixes | Passed after fixes | Passed | `20930aa3` |
| 4l | Passed after fixes | Passed after fixes | Passed | Passed | Verified `13041754` |
| 4m | Passed | Passed after fixes | Passed after fixes | Passed after fixes | Verified `e15e455` |
| 4n | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | Verified `8699d64` |
| 4o | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | Verified `3d81a10` |
| 5a | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | `5195460` |
| 5b | Passed after fixes | Passed | Passed after fixes | Passed | Verified `1212d71` |
| 5c | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | `0e58b8d` |
| 5d | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | `d6f5cd4` |
| 5e | Passed after fixes | Passed after fixes | Passed | Passed | Verified `2f5a683` |
| 6a | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | `2567073` |
| 6b | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | `01a18fc` |
| 6c | Passed after fixes | Passed | Passed after fixes | Passed after fixes | `ec70433` |
| 6d | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | `51ad52a` |
| 6e | Passed after fixes | Passed after fixes | Passed | Passed | Verified `0fbd91f` |
| 6f | Passed | Passed after fixes | Passed after fixes | Passed | Verified `9347c56` |
| 7a | Passed | Passed | Passed | Passed | Verified `8bd786f` |
| 7b | Passed | Passed | Passed | Passed | Verified `8aeb19a` |
| 7c | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | `59332e6` |
| 7d | Passed after fixes | Passed | Passed | Passed after fixes | Verified `95bf51e` |
| 7e | Passed after fixes | Passed after fixes | Passed after fixes | Passed after fixes | `8bc2c68` |
| 7f | Passed after fixes | Passed | Passed after fixes | Passed after fixes | Verified `db09f1e` |
| Prompt timeline | Passed | Passed | Passed | Passed | Verified `9416377` |
| 7g | Passed | Passed | Passed | Passed | Verified `9384114` |
| 7h | Passed after fixes | Passed after fixes | Passed | Passed | Verified `4003388` |

### Post-launch review ledger

| Feature | UX expert | Graphic designer | Software architect | Code complexity reviewer | Final revision |
| --- | --- | --- | --- | --- | --- |
| Automatic Conflict Coordination | [Passed](reviews/phase-coordination/ux.md) | [Passed](reviews/phase-coordination/graphic-design.md) | [Passed](reviews/phase-coordination/architecture.md) | [Passed](reviews/phase-coordination/complexity.md) | Snapshot `09a001f6` on `51eabd8` |
| Conflict Prediction | [Passed](reviews/phase-conflicts/ux.md) | [Passed](reviews/phase-conflicts/graphic-design.md) | [Passed](reviews/phase-conflicts/architecture.md) | [Passed](reviews/phase-conflicts/complexity.md) | Snapshot `69d79a6b` on `51eabd8` |
| Decision Inbox | [Passed](reviews/phase-inbox/ux.md) | [Passed](reviews/phase-inbox/graphic-design.md) | [Passed](reviews/phase-inbox/architecture.md) | [Passed](reviews/phase-inbox/complexity.md) | Snapshot `96f204bc` on `51eabd8` |
| Experimental settings | [Passed](reviews/phase-experimental/ux.md) | [Passed](reviews/phase-experimental/graphic-design.md) | [Passed](reviews/phase-experimental/architecture.md) | [Passed](reviews/phase-experimental/complexity.md) | Snapshot `14c51c6d` on `51eabd8` |
| 5f | Pending | Pending | Pending | Pending | — |
| 8a | [Passed](reviews/phase-8a/ux.md) | [Passed](reviews/phase-8a/graphic-design.md) | [Passed](reviews/phase-8a/architecture.md) | [Passed](reviews/phase-8a/complexity.md) | Snapshot `43dd914c` on `87063fc` |
| 8b | Pending | Pending | Pending | Pending | — |
| 8c | Pending | Pending | Pending | Pending | — |
| 8d | Pending | Pending | Pending | Pending | — |
| 8e | Pending | Pending | Pending | Pending | — |
| 8f | Pending | Pending | Pending | Pending | — |
| 8g | Pending | Pending | Pending | Pending | — |
| 9a | Pending | Pending | Pending | Pending | — |
| 9b | Pending | Pending | Pending | Pending | — |
| 9c | Pending | Pending | Pending | Pending | — |
| 9d | Pending | Pending | Pending | Pending | — |
| 9e | Pending | Pending | Pending | Pending | — |
| 10a | Pending | Pending | Pending | Pending | — |
| 10b | Pending | Pending | Pending | Pending | — |
| 10c | Pending | Pending | Pending | Pending | — |
| 10d | [Passed](reviews/phase-10d/ux.md) | [Passed](reviews/phase-10d/graphic-design.md) | [Passed](reviews/phase-10d/architecture.md) | [Passed](reviews/phase-10d/complexity.md) | `66c58a2` |
| 10e | [Passed](reviews/phase-10e/ux.md) | [Passed](reviews/phase-10e/graphic-design.md) | [Passed](reviews/phase-10e/architecture.md) | [Passed](reviews/phase-10e/complexity.md) | `7e80cbd` · native checks pending |

**10e verification.** The four specialists rechecked the implementation on `7e80cbd`. The integrated build at `35be30e` includes the pins merge and test harness changes. Chrome reported no installability errors in a disposable profile. Launching the installed app in standalone mode, closing mid-turn and reopening restored one request and one reply. A launch with the server stopped showed recovery. Chrome and WebKit exercised restart, one-time sign-in, a missing stylesheet, an open Settings edit, blocked attachment reload, draft restoration and no replay. Browser installation stays outside Settings and ⌘K. Native Safari installation and launching from the physical Dock remain pending. Safari remote automation was disabled and left unchanged.


### 8a verification

The web owner resolved G8a-1 and 8a-UX-1 together. A failed save now scrolls the alert into view and separates Retry and Dismiss. Both design reviewers rechecked the controls at phone and desktop widths. Architecture and complexity also passed the revised build. No disagreements remain.

A separate Chrome run against a temporary server verified order synchronization between two tabs, a full server restart, snoozing, settling both threads, archiving and reopening. The store test verifies duplicate prevention, unchanged thread state and permanent deletion.

Reproduce the reviewed content identifier from a clean checkout of `a272012` using the SHA-256 digest of the sorted file checksums, excluding review records.

```sh
(git diff --name-only 87063fc; git ls-files --others --exclude-standard) | grep -v '^docs/reviews' | LC_ALL=C sort -u | xargs shasum -a 256 | shasum -a 256
```

### Shared automatic title verification

All four reviewers passed the [confirmed walkthrough](thread-delivery.html) and implementation. The implementation owner fixed UX-1 by enabling the simulated GitHub PR client for the single-thread demo. Chrome verified offline refresh, focus on Retry and recovery in both delivery scenarios. The palette still distinguishes the task overview and settled thread by their details. The repeated title in the thread detail remains a minor redundancy. No reviewer requested a change to the approved navigation or Settings behavior.

Reproduce the reviewed snapshot including the walkthrough, excluding review records, from the working tree based on `71d7d85`.

```sh
(git diff --name-only 71d7d85; echo docs/thread-delivery.html) | grep -v '^docs/reviews' | LC_ALL=C sort -u | xargs shasum -a 256 | shasum -a 256
```
