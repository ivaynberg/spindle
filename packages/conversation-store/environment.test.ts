import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openStore } from "./index";

test("server rejects invalid, stale and unconfirmed writes and persists only canonical names", () => {
  const dir = mkdtempSync(join(tmpdir(), "env-test-"));
  const file = join(dir, "store.sqlite");
  let s = openStore(file);
  try {
    expect(s.environment()).toEqual({ revision: 0, patterns: [] });
    const update = (text: string, revision = 0, confirmAll = false) =>
      s.updateEnvironment({ text, revision, confirmAll });
    for (const bad of ["*", "A, **", "TOKEN=secret"]) expect(() => update(bad)).toThrow();
    expect(update(" AWS_*, AWS_*, USER")).toEqual({ patterns: ["AWS_*", "USER"], revision: 1 });
    expect(() => update("*", 0, true)).toThrow("changed elsewhere");
    s.close();
    s = openStore(file);
    expect(s.environment()).toEqual({ patterns: ["AWS_*", "USER"], revision: 1 });
    expect(update("*", 1, true).patterns).toEqual(["*"]);
    expect(update("", 2).patterns).toEqual([]);
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
