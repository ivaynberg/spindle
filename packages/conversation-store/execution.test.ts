import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { openStore } from "./index";

test("provider limits span tasks, refuse stale edits and shrink without preemption", () => {
  const store = openStore(":memory:");
  try {
    const slots = store.scheduling;
    const defaults = slots.limits();
    expect(defaults).toEqual({
      revision: 0,
      policy: "Ask me first",
      minutes: 15,
      codex: 20,
      claude: 20,
      fixture: 20,
    });
    expect(() => slots.update({ ...defaults, codex: 1.5 })).toThrow();
    const one = slots.update({ ...defaults, codex: 1 });
    expect(() => slots.update(defaults)).toThrow("changed");
    const [a, b, c] = ["a", "b", "c"].map((text) => store.begin(text, undefined, "codex"));
    const d = store.begin("d", undefined, "claude");
    const ready = new Set([d, c, b, a]);
    const claim = () => slots.claim(ready).map((job) => job.id);
    expect(claim()).toEqual([a, d]);
    expect(claim()).toEqual([]);
    slots.update({ ...one, codex: 2 });
    expect(claim()).toEqual([b]);
    slots.update({ ...slots.limits(), codex: 1 });
    store.append(a, { kind: "done", summary: "first" });
    expect(claim()).toEqual([]);
    expect(store.thread(b).execution?.state).toBe("running");
    store.append(b, { kind: "failure", text: "second" });
    expect(claim()).toEqual([c]);
  } finally {
    store.close();
  }
});

test("restart preserves admission order, aging, unanswered approvals and follow-ups separately", () => {
  const dir = mkdtempSync(join(tmpdir(), "spindle-execution-"));
  const path = join(dir, "db");
  let s = openStore(path);
  const clock = vi.spyOn(Date, "now").mockReturnValue(100);
  try {
    s.scheduling.update({ ...s.scheduling.limits(), fixture: 1 });
    const sibling = (approval?: string) =>
      s.begin(
        "unblock",
        undefined,
        "fixture",
        undefined,
        undefined,
        undefined,
        undefined,
        [],
        [],
        [],
        { source: "sibling", approval },
      );
    const blocked = sibling("export-17");
    const audit = sibling();
    const direct = s.begin("first user");
    const next = s.begin("second user");
    const ready = new Set([next, direct, audit, blocked]);
    expect(s.scheduling.claim(new Set([audit, next]))).toEqual([]);
    expect(s.scheduling.claim(ready)).toEqual([{ id: direct, followup: false }]);
    const q = s.replaceQueue(direct, { ...s.queue(direct), items: [{ id: "q", text: "later" }] });
    s.close();
    s = openStore(path);
    expect(s.thread(direct).execution?.state).toBe("interrupted");
    expect(s.scheduling.claim(ready)).toEqual([{ id: direct, followup: false }]);
    expect(s.queue(direct)).toEqual(q);
    clock.mockReturnValue(300100);
    expect(s.append(direct, { kind: "done", summary: "ok" })).toBe(true);
    expect(s.scheduling.claim(ready)).toEqual([{ id: audit, followup: false }]);
    s.append(audit, { kind: "done", summary: "ok" });
    expect(s.scheduling.claim(ready)).toEqual([{ id: next, followup: false }]);
    s.append(next, { kind: "done", summary: "ok" });
    expect(s.scheduling.claim(ready)).toEqual([{ id: direct, followup: true }]);
    const hold = s.thread(blocked).execution;
    expect(hold).toMatchObject({ state: "approval", approval: "export-17" });
    expect(() => s.scheduling.approve(blocked, Number(hold?.ticket), "other")).toThrow();
    s.scheduling.approve(blocked, Number(hold?.ticket), "export-17");
    expect(() => s.scheduling.approve(blocked, Number(hold?.ticket), "export-17")).toThrow();
    s.append(direct, { kind: "done", summary: "ok" });
    expect(s.scheduling.claim(ready)).toEqual([{ id: blocked, followup: false }]);
  } finally {
    clock.mockRestore();
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test.each(["retry", "complete", "recorded"] as const)(
  "interrupted native compaction review · %s",
  (result) => {
    const store = openStore(":memory:");
    try {
      const id = store.begin("first", undefined, "codex", "fixed");
      store.identify(id, "session", "fixed");
      store.append(id, { kind: "usage", used: 245 });
      store.append(id, { kind: "done", summary: "ok" });
      store.begin(
        "/compact",
        id,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        [],
        [],
        [],
        { source: "user", compact: true },
      );
      store.scheduling.claim(new Set([id]));
      store.dispatch(id);
      store.identify(id, "session", "fixed", "old");
      if (result === "recorded") store.append(id, { kind: "compacted", manual: true });
      store.scheduling.pause(id);
      store.scheduling.resolve(
        id,
        Number(store.thread(id).execution?.ticket),
        result === "retry" ? "retry" : "complete",
      );
      const boundaries = store.history(id).filter((e) => e.activity.kind === "compacted");
      if (result === "retry") {
        expect(store.session(id)).toMatchObject({
          providerId: "session",
          turnId: undefined,
          dispatched: false,
        });
        expect(store.history(id).at(-1)?.activity).toMatchObject({ kind: "user", compact: true });
        expect(boundaries).toHaveLength(0);
      } else {
        expect(boundaries).toHaveLength(1);
        expect(store.thread(id).working).toBe(false);
      }
    } finally {
      store.close();
    }
  },
);

test("parallel defaults survive restart without rewriting existing tasks or sessions", () => {
  const dir = mkdtempSync(join(tmpdir(), "spindle-settings-"));
  const path = join(dir, "db");
  let s = openStore(path);
  try {
    const first = s.begin("Original", undefined, "codex", "gpt-5");
    s.identify(first, "original-session", "gpt-5", "original-turn");
    s.assignments.decide(first, { op: "policy", policy: "Never" });
    const original = s.session(first);
    const saved = s.scheduling.update({
      ...s.scheduling.limits(),
      policy: "Automatically",
      minutes: 7,
    });
    for (const minutes of [0, 1.3, Infinity, NaN])
      expect(() => s.scheduling.update({ ...saved, minutes })).toThrow();
    expect(() => s.scheduling.update({ ...saved, policy: "invalid" as never })).toThrow();
    s.close();
    s = openStore(path);
    expect(s.scheduling.limits()).toEqual(saved);
    expect(s.session(first)).toEqual(original);
    expect(s.assignments.board(first).policy).toBe("Never");
    expect(
      s.assignments.board(s.begin("Sibling", undefined, "fixture", "local", first)).policy,
    ).toBe("Never");
    expect(s.assignments.board(s.begin("New task")).policy).toBe("Automatically");
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
