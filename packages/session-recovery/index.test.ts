import { expect, test } from "vitest";
import { context, missingSession } from "./index";

test("rebuilds prior turns separately from an unfinished reply", () => {
  const saved = context([
    { position: 1, activity: { kind: "user", text: "old" } },
    { position: 2, activity: { kind: "delta", text: "answer" } },
    { position: 3, activity: { kind: "user", text: "new" } },
    { position: 4, activity: { kind: "delta", text: "partial" } },
  ]);
  expect(saved.prompt).toBe("new");
  expect(saved.partial).toBe("partial");
  expect(saved.restored).toContain("answer");
  expect(saved.restored).not.toContain("partial");
  expect(missingSession("authentication failed")).toBe(false);
});
test("restore one result per turn-scoped call without activity summaries", () => {
  const result = {
    kind: "toolEnd",
    name: "read",
    callId: "a",
    outcome: "succeeded",
    result: "output",
  } as const;
  const saved = context([
    { position: 1, activity: { kind: "user", text: "old" } },
    { position: 2, activity: { kind: "summaryDelta", summaryId: "s", text: "omit me" } },
    { position: 3, activity: result },
    { position: 4, activity: result },
    { position: 5, activity: { kind: "user", text: "next" } },
    { position: 6, activity: { kind: "delta", messageId: "b", text: "start" } },
  ]);
  expect(saved.restored.match(/output/g)).toHaveLength(1);
  expect(saved.restored).not.toContain("omit me");
  expect(saved.messages?.get("b")).toBe("start");
});

test("resolved context reaches fresh and restored turns only when referenced", () => {
  const current = {
    position: 1,
    activity: {
      kind: "user" as const,
      text: "Compare",
      references: [{ label: "Audit", detail: "Sibling summary: retry twice" }],
    },
  };
  const saved = context([current]);
  for (const text of [saved.prompt, saved.restored])
    expect(text).toContain("Sibling summary: retry twice");
  const next = context([current, { position: 2, activity: { kind: "user", text: "New request" } }]);
  expect(next.restored).not.toContain("Sibling summary");
});

test("session reconstruction omits native commands and usage while retaining readable messages", () => {
  const saved = context([
    { position: 1, activity: { kind: "user", text: "old" } },
    { position: 2, activity: { kind: "usage", used: 33, limit: 200 } },
    { position: 3, activity: { kind: "user", text: "/compact", compact: true } },
    { position: 4, activity: { kind: "compacted", manual: true } },
    { position: 5, activity: { kind: "user", text: "next" } },
  ]);
  expect(saved.restored).toContain("old");
  expect(saved.restored).not.toMatch(/compact|33/);
});
