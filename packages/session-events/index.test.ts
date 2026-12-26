import { expect, test } from "vitest";
import { activity } from "./index";

test("reject incomplete tools and empty messages", () => {
  expect(activity.safeParse({ kind: "tool", name: "x" }).success).toBe(false);
  expect(activity.safeParse({ kind: "user", text: "  " }).success).toBe(false);
});
