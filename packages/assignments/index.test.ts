import { expect, test } from "vitest";
import { disposition, proposal } from "./index";

test("ongoing approval only covers siblings and proposals cannot carry user decisions", () => {
  const b = { key: "a", plan: "Plan", version: 1, jobs: [{ title: "A", brief: "Do A" }] };
  expect(disposition("Automatically", proposal.parse(b))).toBe("launch");
  expect(disposition("Never", b)).toBe("denied");
  expect(disposition("Automatically", { ...b, jobs: [{ ...b.jobs[0], newTask: "B" }] })).toBe(
    "review",
  );
  expect(proposal.safeParse({ ...b, policy: "Automatically" }).success).toBe(false);
});
