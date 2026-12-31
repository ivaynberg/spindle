import { expect, test } from "vitest";
import { overlaps } from "./overlaps";

test("only overlapping changes count, even when context lines and new line numbers differ", () => {
  const patch = "@@ -5,3 +6,3 @@\n a\n-old\n+first\n c";
  expect(overlaps(patch, patch)).toEqual([]);
  expect(overlaps(patch, "@@ -6,2 +6,2 @@\n old\n-c\n+second")).toEqual([]);
  expect(overlaps(patch, "@@ -6,2 +6,1 @@\n-old\n c")).toMatchObject([{ line: 6 }]);
  expect(overlaps(patch, "@@ -4,4 +4 @@\n-x\n-a\n-old\n c")).toMatchObject([{ line: 6 }]);
});
test("different insertions must share a gap, including new files", () => {
  const a = "@@ -1,2 +1,3 @@\n a\n+new\n b";
  expect(overlaps(a, "@@ -1,2 +1,3 @@\n a\n+different\n b")).toMatchObject([{ line: 2 }]);
  expect(overlaps(a, "@@ -1,2 +1,3 @@\n+new\n a\n b")).toEqual([]);
  expect(overlaps("@@ -0,0 +1 @@\n+yes", "@@ -0,0 +1 @@\n+no")).toMatchObject([{ line: 1 }]);
});
