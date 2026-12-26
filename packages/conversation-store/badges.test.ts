import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { monogram } from "./badges";
import { openStore } from "./index";

test.each([
  ["Spindle", "SE"],
  ["Fix login timeout", "FT"],
  [" T3 Code", "T3"],
  ["🍂", "TS"],
  ["猫", "猫"],
  ["e\u0301cole", "ÉE"],
  ["a-b", "AB"],
])("monogram for %s", (title, label) => expect(monogram(title)).toBe(label));

test("siblings and search share a permanent badge even after late naming and manual edits", () => {
  const db = openStore(":memory:");
  try {
    const id = db.begin("Opening request");
    const sibling = db.begin("another request", undefined, "fixture", undefined, id);
    expect(db.thread(id).taskBadge).toBeUndefined();
    db.applyTitles(id, { thread: "Retry payment", task: "Checkout retries" });
    const badge = db.thread(id).taskBadge;
    expect(badge).toMatch(/:CR$/);
    db.rename(sibling, "Payment recovery", true);
    db.rename(id, "Guard submit", false);
    expect(db.thread(sibling).taskBadge).toBe(badge);
    expect(db.historySearch("request").map((hit) => hit.taskBadge)).toEqual([badge, badge]);
    const other = db.begin("Pending");
    db.rename(other, "Card refunds", true);
    db.applyTitles(other, { thread: "Retry payment", task: "Wrong name" });
    expect(db.thread(other).taskBadge).toMatch(/:CR$/);
    expect(db.thread(other).taskBadge).not.toEqual(badge);
    const failed = db.begin("Naming failed");
    db.applyTitles(failed);
    expect(db.thread(failed).taskBadge).toMatch(/:NF$/);
  } finally {
    db.close();
  }
});

test("collisions use all colors before numbering, including after database upgrade and recovery", () => {
  const home = mkdtempSync(join(tmpdir(), "badges-"));
  const file = join(home, "store");
  let db = openStore(file);
  try {
    const ids = Array.from({ length: 9 }, (_, i) =>
      db.begin("same", undefined, "fixture", undefined, undefined, `Card ${i} refunds`),
    );
    const keys = () => ids.map((id) => db.thread(id).taskBadge);
    expect(new Set(keys()).size).toBe(9);
    expect(keys().at(-1)).toMatch(/:CR·2$/);
    db.close();
    const raw = new DatabaseSync(file);
    raw.exec(
      "DROP INDEX task_badge; ALTER TABLE tasks DROP COLUMN badge; DELETE FROM __drizzle_migrations WHERE created_at=1798000000084; UPDATE tasks SET archived=1",
    );
    raw.close();
    db = openStore(file);
    const migrated = keys();
    expect(new Set(migrated).size).toBe(9);
    expect(migrated.filter((key) => key?.endsWith("·2"))).toHaveLength(1);
    const pending = db.begin("Restart recovery");
    db.close();
    db = openStore(file);
    expect(keys()).toEqual(migrated);
    expect(db.thread(pending).taskBadge).toMatch(/:RR$/);
  } finally {
    db.close();
    rmSync(home, { recursive: true, force: true });
  }
});
