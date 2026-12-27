import { expect, test } from "vitest";
import { summarize } from "./recap";

test("only the latest visible prompt and its own answer contribute", () => {
  const rows = [
    { role: "user", id: 1, text: "Previous" },
    { role: "assistant", id: 2, text: "Next: Old plan" },
    { role: "user", id: 3, text: "Export orders" },
  ] as const;
  expect(summarize([...rows])).toMatchObject({
    goal: "Export orders",
    latest: "No reply yet.",
    next: "No next step stated.",
  });
  expect(
    summarize([
      ...rows,
      { role: "assistant", id: 4, text: "Tests passed. **Next step:** Check Excel." },
    ]),
  ).toMatchObject({ latest: "Tests passed.", next: "Check Excel." });
  expect(
    summarize([
      ...rows,
      { role: "assistant", id: 4, text: "Next: Deploy" },
      { role: "failure", id: 5, text: "Failed" },
    ]),
  ).toMatchObject({ latest: "Failed", next: "No next step stated." });
  expect(summarize([{ role: "user", id: 1, text: "compact", compact: true }])).toBeUndefined();
  expect(summarize([{ role: "user", id: 1, text: "a".repeat(500) }])?.goal).toHaveLength(180);
});
test("failures stay with their own turn even after later activity", () => {
  const rows = [
    { role: "user", id: 1, text: "Review" },
    { role: "assistant", id: 2, text: "Reviewed." },
    { role: "user", id: 3, text: "compact", compact: true },
    { role: "failure", id: 4, text: "Compaction failed" },
  ] as const;
  expect(summarize([...rows])?.latest).toBe("Reviewed.");
  expect(
    summarize([
      { role: "user", id: 1, text: "Review" },
      { role: "failure", id: 2, text: "Review failed" },
      ...rows.slice(2),
    ])?.latest,
  ).toBe("Review failed");
});
