import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { scanConflicts } from "./conflicts";

test("parent removes scan scratch space even if the child times out", async () => {
  const home = mkdtempSync(join(tmpdir(), "sp-conflict-"));
  try {
    await expect(scanConflicts(home, [], 1)).rejects.toThrow();
    expect(readdirSync(home)).toEqual([]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
