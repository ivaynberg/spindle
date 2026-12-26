import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openStore } from "./index";

test("the saved order belongs to one active turn and survives both sides of handoff", () => {
  const dir = mkdtempSync(join(tmpdir(), "spindle-followups-"));
  const path = join(dir, "state");
  let store = openStore(path);
  try {
    const id = store.begin("first");
    const empty = store.queue(id);
    const items = [
      { id: "a", text: "test" },
      { id: "b", text: "fix" },
    ];
    const saved = store.replaceQueue(id, { ...empty, items });
    expect(() => store.replaceQueue(id, empty)).toThrow("changed");
    expect(() => store.replaceQueue(id, { ...saved, items: [items[0], items[0]] })).toThrow(
      "Invalid",
    );
    expect(() =>
      store.replaceQueue(id, { ...saved, items: [...items, { id: "c", text: "x".repeat(32000) }] }),
    ).toThrow("32,000");
    store.dispatch(id);
    store.close();
    store = openStore(path);
    expect(store.queue(id)).toEqual(saved);
    expect(store.append(id, { kind: "done", summary: "ok" })).toBe(true);
    store.close();
    store = openStore(path);
    expect(store.session(id).dispatched).toBe(false);
    expect(store.queue(id).items).toEqual([]);
    expect(store.thread(id).working).toBe(true);
    expect(() => store.replaceQueue(id, { ...store.queue(id), owner: empty.owner, items })).toThrow(
      "changed",
    );
    expect(store.history(id).map((e) => e.activity.kind)).toEqual(["user", "done", "user"]);
    expect(store.history(id).at(-1)?.activity).toMatchObject({ text: "test\n\nfix" });
    expect(store.append(id, { kind: "done", summary: "ok" })).toBe(false);
    expect(() => store.replaceQueue(id, store.queue(id))).toThrow("changed");
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("failed turns hold the batch and reject stale or repeated release", () => {
  const store = openStore(":memory:");
  try {
    const id = store.begin("Investigate");
    store.dispatch(id);
    const saved = store.replaceQueue(id, {
      ...store.queue(id),
      items: [
        { id: "1", text: "Test" },
        { id: "2", text: "Fix" },
      ],
    });
    expect(store.append(id, { kind: "failure", text: "Interrupted" })).toBe(false);
    expect(store.history(id)).toHaveLength(2);
    expect(() => store.begin("overlap", id)).toThrow("paused");
    expect(() => store.resumeQueue(id, saved.revision)).toThrow("changed");
    const held = store.queue(id);
    expect(held.held).toBe(true);
    store.resumeQueue(id, held.revision);
    expect(store.history(id).at(-1)?.activity).toMatchObject({ kind: "user", text: "Test\n\nFix" });
    expect(() => store.resumeQueue(id, held.revision)).toThrow("changed");
  } finally {
    store.close();
  }
});

test("steer binds the saved row, blocks competing edits and never replays an uncertain request", () => {
  const dir = mkdtempSync(join(tmpdir(), "spindle-steer-"));
  const path = join(dir, "state");
  let store = openStore(path);
  try {
    const id = store.begin("first");
    const items = [
      { id: "a", text: "first" },
      { id: "b", text: "second" },
    ];
    const saved = store.replaceQueue(id, { ...store.queue(id), items });
    const { owner, revision } = saved;
    expect(() => store.reserveSteer(id, owner + 1, revision, "a")).toThrow("changed");
    expect(store.reserveSteer(id, owner, revision, "b")).toBe("second");
    expect(() => store.reserveSteer(id, owner, revision, "b")).toThrow("changed");
    expect(() => store.replaceQueue(id, store.queue(id))).toThrow("changed");
    store.settleSteer(id, owner, revision, false);
    expect(store.queue(id).items).toEqual(saved.items);
    const next = store.queue(id).revision;
    store.reserveSteer(id, owner, next, "a");
    store.settleSteer(id, owner, next, true);
    expect(() => store.settleSteer(id, owner, next, true)).toThrow();
    expect(store.queue(id).owner).toBe(owner);
    store.reserveSteer(id, owner, store.queue(id).revision, "b");
    store.close();
    store = openStore(path);
    expect(store.append(id, { kind: "done", summary: "finished" })).toBe(false);
    expect(store.queue(id)).toMatchObject({ held: true, items: [{ id: "b", steering: true }] });
    expect(store.history(id).map((e) => e.activity.kind)).toEqual(["user", "steer", "done"]);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
