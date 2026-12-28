# Workspace CLI help · Graphic design

Independent graphic design reviewer · 2026-12-28 · Base `df86c04` · Candidate `1b4d41bc` · Final reviewed diff `fb98780f` · **Passed**

### Scope and evidence

I ran the bundled workspace-cli client on macOS and compared the output with the confirmed internal walkthrough. The repository commands sit together near the top, ahead of the longer assignment examples. At 80 columns the full furnish command occupies one line and the indented explanation directly underneath preserves the distinction between the command and its result. The output uses plain text without color or theme dependencies.

I ran `yarn vitest run packages/workspace-cli packages/workspace-bridge/index.test.ts`. All five tests passed, including help capture failure, socket denial, repeat furnishing with edits and competing pushes. The denial message names **Add repository**, matching the inspector disclosure. The submit button remains **Furnish checkout**. I inspected the shared provider instructions used by agent-codex and agent-claude. No live account, model compliance, browser theme or screenshot testing was involved. The changed surface is CLI text.

### Integration checks

- **Settings** — The existing GitHub trusted owners preference controls discovery. The automatic reference adds no choice or visible state needing another control.
- **Command palette (⌘K)** — The provider receives the reference automatically. Inspection of the palette actions and inspector confirms no extra action, shortcut or disabled state is needed for recovery.

### Findings

GD-1 · Minor, resolved. On the original candidate, running `node packages/workspace-cli/client.cjs --help | fold -w 80` leaves the period after “across sibling threads” alone on the next line. The task-wide command remains clear. I recommended a shorter description to the implementation owner. This is nonblocking.

### Recheck and residual risks

I reran the 80-column check on `fb98780f`. The new “List this task’s repositories.” fits on one line. The reference remains readable with wrapping and its recovery wording matches the existing UI. Older long assignment examples still wrap on narrow terminals.
