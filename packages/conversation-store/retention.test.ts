import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test, vi } from "vitest";
import { openStore } from "./index";

const day = 86400000;
test("raw results expire independently by completion time, including settled forks and legacy calls", () => {
  const dir = mkdtempSync("/tmp/sp7f-");
  const path = `${dir}/db`;
  const start = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  let store = openStore(path);
  try {
    const id = store.begin("Inspect release");
    store.append(id, { kind: "summaryDelta", summaryId: "s", text: "Checked build" });
    store.append(id, { kind: "toolStart", callId: "a", category: "command", name: "build" });
    store.append(id, {
      kind: "toolEnd",
      callId: "a",
      name: "build",
      outcome: "failed",
      result: `private-marker${"x".repeat(50000)}`,
    });
    clock.mockReturnValue(start + 1);
    store.append(id, { kind: "tool", name: "identity", result: "secret" });
    store.append(id, { kind: "tool", name: "empty", result: "" });
    store.append(id, { kind: "delta", text: "Report ready" });
    store.append(id, { kind: "done", summary: "Build failed" });
    store.fork("copy", id, "copy", false);
    store.mark(id, true);
    expect(store.historySearch("secret")).toEqual([]);
    const original = store.history(id);
    expect(store.retention.settings()).toEqual({ days: 7, revision: 0 });
    clock.mockReturnValue(start + 7 * day - 1);
    expect(store.retention.expire()).toBe(0);
    clock.mockReturnValue(start + 7 * day);
    expect(store.retention.expire()).toBe(2);
    expect(store.history(id)[4].activity).toMatchObject({ result: "secret" });
    store.close();
    store = openStore(path);
    expect(store.retention.expire()).toBe(0);
    clock.mockReturnValue(start + 7 * day + 1);
    expect(store.retention.expire()).toBe(4);
    expect(store.retention.expire()).toBe(0);
    for (const entry of original) {
      const a = entry.activity;
      if (a.kind === "tool" || a.kind === "toolEnd") {
        delete a.result;
        a.expired = true;
      }
    }
    expect(store.history(id)).toEqual(original);
    expect(store.history("copy")).toEqual(original);
    expect(store.historySearch("Report ready")).toHaveLength(2);
    const db = new DatabaseSync(path, { readOnly: true });
    expect(
      db
        .prepare(
          "SELECT count(*) n FROM events WHERE body LIKE '%private-marker%' OR body LIKE '%secret%'",
        )
        .get()?.n,
    ).toBe(0);
    db.close();
  } finally {
    clock.mockRestore();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("shortening rechecks the preview and rolls back a failed write; untimed old results use turn end", () => {
  const dir = mkdtempSync("/tmp/sp7f-");
  const path = `${dir}/db`;
  let store = openStore(path);
  try {
    const id = store.begin("Upgrade");
    store.append(id, { kind: "tool", name: "identity", result: "short" });
    store.append(id, { kind: "done", summary: "Complete" });
    store.begin("Later turn", id);
    store.append(id, { kind: "done", summary: "After clock correction" });
    store.close();
    const db = new DatabaseSync(path);
    db.exec(`DROP INDEX result_completion; DROP TABLE result_retention;
DELETE FROM __drizzle_migrations WHERE created_at=1798000000074;
UPDATE events SET body=json_remove(body,'$.atMs') WHERE position=2;
UPDATE events SET body=json_set(body,'$.atMs',${Date.now() - 4 * day}) WHERE position=3;
UPDATE events SET body=json_set(body,'$.atMs',${Date.now() - 9 * day}) WHERE position=5;`);
    store = openStore(path);
    const r = store.retention;
    expect(r.preview(7)).toBe(0);
    expect(r.preview(3)).toBe(1);
    expect(() => r.preview(0)).toThrow();
    const input = { revision: 0, days: 3, affected: 1 };
    expect(() => r.save({ ...input, affected: 0 })).toThrow(/Review/);
    db.exec(
      "CREATE TRIGGER blocked BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'busy'); END;",
    );
    expect(() => r.save(input)).toThrow(/busy/);
    expect(r.settings().days).toBe(7);
    expect(r.preview(3)).toBe(1);
    db.exec("DROP TRIGGER blocked");
    db.close();
    expect(r.save(input).expired).toBe(1);
    expect(() => r.save(input)).toThrow(/changed/);
    store.close();
    store = openStore(path);
    expect(store.retention.settings()).toEqual({ days: 3, revision: 1 });
    expect(store.retention.expire()).toBe(0);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
