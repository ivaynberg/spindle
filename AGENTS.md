# Spindle development

Follow the [architecture](docs/architecture.md) and [roadmap](docs/roadmap.md).

- Enable the [pre-commit hook](README.md#commit-checks) in each clone. Format and lint staged code before every commit. Fix failures and never bypass the hook.
- Build thin applications from [atomic Yarn workspaces](docs/package-boundaries.md). Keep each package cohesive, independently testable, and explicit about its public surface. Enforce acyclic dependencies and browser/server separation.

## Debugging Spindle threads and tasks

When the user reports a Spindle issue with an ID or URL, follow the [read-only investigation guide](docs/development.md#debugging-by-thread-or-task-id). Resolve the reference in the affected Spindle instance, trace the relevant turn and compare persisted state with the code before proposing a fix. Keep login fragments and private transcript content out of reports. Assume the instance is production. Never change application settings, deployment configuration or live work during the read-only investigation, even temporarily. If read-only investigation leaves the root cause unresolved and the next step would change the installation, pause. Explain exactly what would change, why, the expected impact and how to undo it. Ask for explicit approval and wait for the user’s reply. Proceed only with the approved changes.

<a id="phase-workflow"></a>

## Feature workflow

Apply these steps to each atomic feature separately. When launching an implementation thread, supply enough context for both descriptions and include the required message order and both integration checks in its prompt.

Every **Implementation plan** must briefly state what should change in **Settings** and the **command palette (⌘K)**. Give a separate reason for each, including when no change is needed. Give the initial assessment in the opening message, then verify it against the current UI, code and specifications before building the walkthrough.

- Check [Settings](docs/settings.md) for existing preferences to honor or extend. Decide whether users need a new preference, its default and where it applies.
- Check the [command palette](docs/architecture.md#command-palette) for relevant actions, navigation, search results and shortcuts. Decide what should be discoverable in each context. Reuse existing actions and preserve permissions and confirmations.
- Show applicable integrations in the walkthrough, implement and test them with the feature, and document the behavior. Give all four reviewers both decisions to verify.

1. **Send both descriptions before doing any prototype work.** The implementation thread’s first message must contain the actual **Feature summary** (goal, user impact and completion criteria), followed by the **Implementation plan** (approach, affected components and verification). Send this standalone message before inspecting the UI, creating files or generating a preview. A promise to explain later does not satisfy this step. Continue immediately without asking for approval of the descriptions.
2. **Build the prototype.** Before implementation, create a high-fidelity interactive walkthrough with realistic sample data. Inspect the current app UI first. Show the proposed change in the actual screen layout, matching the surrounding controls, typography, spacing, colors, icons, responsive behavior and interaction states. Reuse existing components and styles where practical. Compare the prototype with the current app before presenting it. Wireframes alone do not satisfy this step. Guide the user from the starting state through each decision, the expected outcome, and a failure and recovery. Cover the feature exit checks. For internal changes, simulate the relevant CLI or system behavior and show what the user can observe. Label simulated results.
3. **Wait for explicit user confirmation.** Before rendering or linking the walkthrough, repeat the feature summary and implementation plan in that order so they remain visible above the prototype even when progress updates collapse. Use the same order in the final handoff. Revise the walkthrough as requested, and obtain confirmation of the current version before writing implementation code or tests. Approval covers only this feature.
4. **Implement in one pass.** Once confirmed, complete the entire approved feature, including tests, documentation and exit checks, without routine approval stops. Fix failures as you go. If a material change to the approved behavior becomes necessary, revise the walkthrough and confirm the change with the user.
5. **Run independent reviews automatically.** Immediately after implementation and verification, launch four separate review agents for UX, graphic design, software architecture and code complexity. Give them the same working build, changed code, confirmed walkthrough and [specialist criteria](docs/reviews.md). Wait for all four reports, address findings, obtain rechecks and record the results in the [ledger](docs/reviews.md#feature-review-ledger). Keep incomplete assessments pending. Prototype confirmation, tests and self-review cannot substitute for specialist approval.

## Reviews on request

When the user asks for a review, including between features, launch four independent review agents by default. Assign one each to UX, graphic design, software architecture, and code complexity. Honor any narrower scope or specific roles the user requests.

Give each agent the same candidate revision or working tree snapshot and the relevant [specialist criteria](docs/reviews.md). Have the UX and graphic design agents exercise the working build when applicable. Wait for all requested assessments, then report findings in severity order with evidence, suggested fixes, disagreements, and any gaps in coverage.

For a review-only request, leave the implementation and feature ledger unchanged. Apply the feature reporting and recheck procedure when reviewing a feature for completion.
