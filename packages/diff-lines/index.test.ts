import { expect, test } from "vitest";
import { lines } from "./index";

test("paired replacements retain independent context positions across hunks", () => {
  const patch = "@@ -1,3 +1,4 @@\n first\n-old\n+new\n+extra\n last\n@@ -20 +21 @@\n-x\n+y";
  const rows = lines(patch, true);
  expect(rows.map((r) => [r.old?.line, r.new?.line])).toEqual([
    [undefined, 0],
    [1, 1],
    [2, 2],
    [undefined, 3],
    [3, 4],
    [undefined, 0],
    [20, 21],
  ]);
  expect(lines(patch)).toHaveLength(9);
});
