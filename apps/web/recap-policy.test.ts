import { expect, test } from "vitest";
import { dueForRecap } from "./recap-policy";

test("activity including sibling messages restarts the delay and unavailable history respects dismissal", () => {
  const away = { left: 1, returned: 600001 };
  expect(dueForRecap(away, 10, 1, 2, null)).toBe(true);
  expect(dueForRecap(away, 10, 2, 2, null)).toBe(false);
  expect(dueForRecap(away, 10, 1, undefined, "2")).toBe(false);
  expect(dueForRecap(away, 10, 1, 2, "2")).toBe(false);
  expect(dueForRecap(away, 10, 1, 3, "2")).toBe(true);
});
