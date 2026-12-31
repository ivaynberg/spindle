import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openStore } from "./index";

test("experimental settings survive reopening and reject outdated drafts", () => {
  const dir = mkdtempSync(join(tmpdir(), "spindle-flags-"));
  const file = join(dir, "store.sqlite");
  let store = openStore(file);
  try {
    const initial = store.experimental.settings();
    expect(initial).toEqual({
      coordination: false,
      decisionInbox: false,
      conflictPrediction: false,
      revision: 0,
    });
    const saved = store.experimental.update({ ...initial, decisionInbox: true });
    expect(saved).toEqual({ ...initial, decisionInbox: true, revision: 1 });
    store.close();
    store = openStore(file);
    expect(() => store.experimental.update({ ...initial, conflictPrediction: true })).toThrow(
      "changed elsewhere",
    );
    expect(store.experimental.settings()).toEqual(saved);
    expect(store.experimental.update({ ...saved, conflictPrediction: true })).toEqual({
      ...saved,
      conflictPrediction: true,
      revision: 2,
    });
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
