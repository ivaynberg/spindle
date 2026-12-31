import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openStore } from "./index";

test("coordinating snapshots are durable, scoped, idempotent and never start turns", () => {
  const home = mkdtempSync("/tmp/sp-coord-");
  const path = join(home, "db");
  let s = openStore(path);
  try {
    const a = s.begin("A"),
      b = s.begin("B", undefined, "fixture", "local", a),
      other = s.begin("C");
    for (const id of [a, b, other]) s.append(id, { kind: "done", summary: "Ready" });
    const task = s.thread(a).task;
    const m = { repo: "acme/web", path: "src/page.ts", base: "base", line: 2, first: a, second: b };
    const scan = { matches: [m, m], incomplete: [] };
    expect(
      s.experimental.update({ ...s.experimental.settings(), coordination: true }).coordination,
    ).toBe(false);
    expect(s.coordination.reconcile(task, scan)).toBe(false);
    s.experimental.update({
      ...s.experimental.settings(),
      conflictPrediction: true,
      coordination: true,
    });
    expect(s.coordination.reconcile(task, scan)).toBe(true);
    expect(s.coordination.reconcile(task, scan)).toBe(false);
    expect(s.coordination.inbox(a)).toHaveLength(1);
    const { id } = s.coordination.inbox(a)[0];
    expect(s.coordination.inbox(other)).toEqual([]);
    expect(() => s.coordination.vote(other, id, true)).toThrow();
    expect(() => s.coordination.choose(id, a)).toThrow();
    s.coordination.vote(a, id, true);
    expect(s.coordination.vote(b, id, false)).toMatchObject({ state: "agreed", owner: a });
    s.close();
    s = openStore(path);
    expect(s.coordination.reconcile(task, scan)).toBe(false);
    expect(s.coordination.inbox(b)[0]).toMatchObject({ id, state: "agreed", owner: a });
    expect(() => s.coordination.vote(b, id, true)).toThrow();
    s.coordination.reconcile(task, { matches: [], incomplete: ["acme/web"] });
    expect(s.coordination.inbox(a)[0].state).toBe("agreed");
    s.coordination.reconcile(task, { matches: [], incomplete: [] });
    expect(s.coordination.inbox(a)[0].state).toBe("resolved");
    s.coordination.reconcile(task, scan);
    const next = s.coordination.inbox(a)[1].id;
    expect(next).not.toBe(id);
    s.coordination.vote(a, next, true);
    expect(s.coordination.vote(b, next, true).state).toBe("disputed");
    expect(() => s.coordination.choose(next, other)).toThrow();
    s.coordination.choose(next, b);
    s.coordination.choose(next, b);
    expect(() => s.coordination.choose(next, a)).toThrow();
    for (const thread of [a, b]) {
      expect(s.coordination.inbox(thread)[1]).toMatchObject({ owner: b, state: "chosen" });
      expect(s.thread(thread).working).toBe(false);
      expect(s.history(thread)).toHaveLength(2);
    }
    s.experimental.update({ ...s.experimental.settings(), conflictPrediction: false });
    expect(s.experimental.settings().coordination).toBe(false);
    expect(s.coordination.inbox(a)).toEqual([]);
    expect(() => s.coordination.vote(a, next, true)).toThrow();
  } finally {
    s.close();
    rmSync(home, { force: true, recursive: true });
  }
});
