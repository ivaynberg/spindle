import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { openStore } from "./index";

test("archival preserves messages, releases names and restores only under a unique name", () => {
  const s = openStore(":memory:");
  try {
    const id = s.begin("Invoice exports");
    expect(() => s.archive.manual(id)).toThrow("completed");
    s.append(id, { kind: "done", summary: "Ready" });
    s.mark(id, true);
    expect(s.archive.settings().days).toBeNull();
    expect(s.archive.sweep()).toBe(false);
    s.archive.manual(id);
    expect(s.historySearch("Invoice")[0]).toMatchObject({ thread: id, archived: true });
    const next = s.begin(
      "New work",
      undefined,
      "fixture",
      "local",
      undefined,
      "  INVOICE exports ",
    );
    expect(() => s.mark(id, false)).toThrow("already in use");
    expect(s.thread(id).archived).toBe(true);
    expect(() => s.begin("bypass", undefined, "fixture", "local", id)).toThrow("archived");
    s.mark(id, false, [], "Billing follow-up");
    expect(s.thread(id)).toMatchObject({ taskTitle: "Billing follow-up", settled: false });
    expect(s.thread(next).taskTitle).toBe("INVOICE exports");
    expect(s.historySearch("Invoice")[0].archived).toBeFalsy();
  } finally {
    s.close();
  }
});

test("the completion clock survives restart and races PR association in either order", () => {
  const home = mkdtempSync(join(tmpdir(), "archive-"));
  const file = join(home, "db");
  let s = openStore(file);
  const clock = vi.spyOn(Date, "now");
  try {
    const start = Date.now();
    clock.mockReturnValue(start);
    const id = s.begin("Ship invoices");
    s.append(id, { kind: "done", summary: "ok" });
    s.mark(id, true);
    const task = s.thread(id).task;
    for (const days of [0, -1, 1.5]) expect(() => s.archive.save({ days, revision: 0 })).toThrow();
    s.archive.save({ days: 2, revision: 0 });
    expect(() => s.archive.save({ days: null, revision: 0 })).toThrow("changed");
    s.close();
    clock.mockReturnValue(start + 2 * 86400000 - 1);
    s = openStore(file);
    expect(s.archive.sweep()).toBe(false);
    clock.mockReturnValue(start + 2 * 86400000);
    expect(s.archive.sweep()).toBe(true);
    expect(s.thread(id).archived).toBe(true);
    const pr = {
      node: "N1",
      repo: "org/api",
      number: 11,
      title: "fix",
      branch: "fix",
      head: "a",
      target: "main",
      state: "Open" as const,
    };
    s.pulls.save(task, pr);
    expect(s.list()[0].delivery?.open).toBe(1);
    expect(s.thread(id).archived).toBeFalsy();
    expect(s.archive.sweep()).toBe(false);
    expect(() => s.archive.manual(id)).toThrow("completed");
    s.pulls.save(task, { ...pr, state: "Merged" });
    expect(s.archive.sweep()).toBe(false);
    clock.mockReturnValue(start + 4 * 86400000);
    s.pulls.save(task, { ...pr, node: "N2", number: 12 });
    expect(s.archive.sweep()).toBe(false);
    expect(s.list()[0].delivery?.open).toBe(1);
  } finally {
    clock.mockRestore();
    s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
