# Shared title complexity review

Independent code complexity reviewer · 2026-12-27 · base `71d7d85` · candidate `f5ad4fc8` · final diff `d8b7b11f`

**Verdict — Passed**

## Scope and evidence

Reviewed the [confirmed walkthrough](../../thread-delivery.html), built checkout on macOS with Node 26 and Yarn 4, and changes in automatic-titles, api-server, conversation-store and their test fixtures. I ran the adapter, store index and badge suites. All 30 tests passed. I inspected the browser tests for settlement, overview navigation, edits during generation, suffixes and restart. I did not rerun Chrome or contact real providers or GitHub.

Previously the send handler decided whether to request both names. The adapter used three conditional expressions to vary fixture output, prompt and validation. The store separately checked who could update the task. Now the handler always requests one thread title for a new thread. The adapter takes four arguments instead of five and returns one string. All three conditional expressions are gone. No new workspace, dependency or public operation was added.

I traced a sibling created while the first title is pending. Only the original unnamed task records that first thread as its title source. Manual edits clear the applicable guard independently. The same transaction applies the result, resolves duplicate task names with the existing allocator and assigns the badge. A failed request retains the excerpts and still assigns the badge. The tests also cover retaining a badge after manual renaming and finding its siblings in search.

## Integration checks

- **Settings** — The existing optional name field covers explicit naming. There is no extra default or preference to synchronize. The adapter still reads provider environment rules at launch.
- **Command palette (⌘K)** — The existing task and thread IDs in `apps/web/palette.tsx` dispatch separately to the overview and transcript. Matching labels require no extra handlers, shortcuts or availability rules. The delivery test checks both destinations by their details.

## Findings

No complexity defects found. The sole ownership check remains in storage. A distinct thread rename or numbered task name can still yield different labels as approved.

## Recheck and residual risks

Rechecked the final fixture and Playwright diff. Both delivery scenarios now select the same simulated GitHub adapter and share one refresh, focus and retry check. This removes duplicate setup and assertions without changing production branching. Passed on `d8b7b11f`. The original asynchronous request and shutdown guards are unchanged. Live title quality was outside this review.
