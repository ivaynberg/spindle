import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openStore } from "./index";

test("pins are ordered, unique and independent of attention, archive and agent work", () => {
  const home = mkdtempSync(join(tmpdir(), "pins-")),
    path = join(home, "db");
  let s = openStore(path);
  try {
    const id = s.begin("Duplicate payment"),
      other = s.begin("Invoices");
    for (const t of [id, other]) s.append(t, { kind: "done", summary: "Ready" });
    const task = { kind: "task", id: s.thread(id).task } as const,
      thread = { kind: "thread", id } as const,
      invoice = { kind: "thread", id: other } as const;
    const before = s.list();
    for (const p of [thread, task, invoice, thread]) s.pins.edit({ ...p, action: "pin" });
    expect(s.pins.list()).toEqual([thread, task, invoice]);
    const up = { ...task, action: "up", neighbor: thread } as const;
    expect(s.pins.edit(up)).toEqual([task, thread, invoice]);
    expect(() => s.pins.edit(up)).toThrow("order changed");
    expect(s.list()).toEqual(before);
    s.close();
    s = openStore(path);
    expect(s.pins.list()).toEqual([task, thread, invoice]);
    const wake = Date.now() + 60000;
    s.snooze(id, wake);
    s.pins.edit({ ...thread, action: "down", neighbor: invoice });
    expect(s.thread(id)).toMatchObject({ wake, working: false });
    expect(s.pins.list()).toEqual([task, invoice, thread]);
    s.mark(id, true);
    s.archive.manual(id);
    expect(s.pins.list()).toEqual([invoice]);
    expect(() => s.pins.edit({ ...task, action: "pin" })).toThrow("unavailable");
    s.mark(id, false);
    expect(s.pins.list()).toEqual([task, invoice, thread]);
    s.purgeTask(task.id);
    expect(s.pins.list()).toEqual([invoice]);
    expect(() => s.pins.edit({ ...thread, action: "pin" })).toThrow("unavailable");
    expect(s.pins.edit({ ...invoice, action: "unpin" })).toEqual([]);
  } finally {
    s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
