# Atomic package architecture

Spindle uses a TypeScript monorepo with Yarn workspaces. Decompose the implementation into small packages with a single cohesive responsibility, a narrow public API, and tests that can run in isolation. The web, CLI, and server applications assemble these packages. They should contain little business logic.

## Extraction rules

- Identify the smallest meaningful behavior that can change and be tested independently. Give it one owner. Write down the package’s purpose, inputs, outputs, permitted dependencies, and invariants before exposing it.
- Separate policy from side effects. For example, deciding whether a PR is eligible belongs in a pure package. Calling GitHub and interpreting the response belong in an adapter.
- Keep helper functions, local types, and UI details private while they change with their parent behavior. Extract them when they acquire an independent lifecycle, a distinct test boundary, multiple consumers, or privileged dependencies.
- Create packages with their first production behavior and tests. Avoid empty placeholders, catch-all shared packages, and wrappers that merely forward calls. If two packages repeatedly change together, review whether they form one responsibility.
- Favor direct imports through declared package exports. Keep internal files private. The same package can serve multiple applications without becoming a separately deployed service.

## Workspace map

Run `yarn boundaries` for the dependency graph. The [applications](../apps) assemble the following [packages](../packages).

| Responsibility | Workspaces |
| --- | --- |
| API and UI | api-contracts, api-server, conversation-view, ui-primitives, diff-lines, settings |
| Conversation and task state | conversation, conversation-store, thread-lifecycle, assignments, automatic-titles |
| Provider execution | agent-process, agent-fixture, agent-codex, agent-claude, session-events, session-recovery, turn-runner |
| Git and delivery | local-git, git-transport, repo-catalog, workspace-cli, workspace-bridge, workspace-inspection, github-push, delivery |

## Dependency rules

1. **Domain packages** own invariants and deterministic transformations. They can depend on narrow types and other acyclic domain modules. Keep React, Node process APIs, SQLite, network access, and provider-specific payloads out.
2. **Use cases** coordinate domain packages and define the small interfaces needed for external operations. Inject implementations at the application boundary. Pass time and generated identities explicitly where tests depend on them.
3. **Adapters** implement these interfaces. Keep filesystem access, process invocation, socket connections, provider protocols, and SQL in their respective adapters. Keep each provider’s wire format private. Shared event types describe behavior the application understands.
4. **UI features** consume browser-safe contracts, view models, and design primitives. Keep Git, database and agent code outside the browser bundle. A feature does not import another feature’s private store. Keep task and thread identity consistent across all views.
5. **Application entry points** wire adapters, register routes, and own startup and shutdown. No package imports an application. No application imports another application. Test fixtures stay out of production bundles.

### Worked example — merge approval

The delivery view submits an intent containing the reviewed plan revision. The server authenticates the user. The delivery runner reads current facts through injected adapters. The approval package compares revisions, the dependency graph identifies unmet prerequisites, and merge eligibility returns a decision with reasons. Only the runner can request the GitHub adapter to execute an eligible operation. The store records the outcome for recovery.

Test each rule with plain data. Test the runner against fake interfaces, then exercise the assembled path with a disposable repository. Changing a badge color should touch presentation only. Changing GitHub response parsing should leave eligibility tests unchanged.

<a id="enforcement-from-phase-1"></a>

## Enforcement

- Declare workspace dependencies explicitly and expose supported entry points through package exports. Add automated checks for cycles, undeclared imports, private paths, forbidden layer dependencies, and server-only code entering the web bundle. Run these with type checks, Biome and Vitest.
- Require a focused test for each behavior package and contract tests at provider, IPC, persistence and GitHub boundaries. Run integration tests in the consuming application. Keep end-to-end workflows in Playwright.
- Capture the package dependency graph and complexity baseline. At each feature, review new edges, public exports, highly connected packages, duplicated concepts, and the number of packages changed for one feature. Record justified exceptions with the affected import, owner and review point.
- Use the [architecture and complexity reviews](reviews.md) to decide which boundaries to refine. A package split succeeds when its contract and tests make the next change easier to understand.

### Assignment policy

`@spindle/assignments` validates agent proposals and human decisions, determines
whether a proposal needs approval, and defines the browser-safe assignment view.
It depends only on Zod. It has no storage or execution authority. The conversation
store binds caller identities, checks versions and persists tickets atomically.
