import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { openStore } from "./index";

const done = { kind: "done", summary: "OK" } as const;
test("one slot releases, ages and reacquires once after restart", () => {
  const dir = mkdtempSync("/tmp/4h-"),
    path = join(dir, "db");
  let s = openStore(path);
  const clock = vi.spyOn(Date, "now").mockReturnValue(100);
  try {
    s.scheduling.update({ ...s.scheduling.limits(), fixture: 1 });
    const a = s.begin("Form"),
      b = s.begin("API", undefined, "fixture", "local", a);
    s.append(b, done);
    s.snooze(b, 3600000);
    const ready = new Set([a, b]);
    const claim = () => s.scheduling.claim(ready).map((t) => t.id);
    expect(claim()).toEqual([a]);
    const q = s.questions.ask(a, b, "Field?");
    expect(q.deadline).toBe(900100);
    expect(s.questions.ask(a, b, "Field?")).toEqual(q);
    expect(s.append(a, done)).toBe(false);
    expect(s.questions.deliver(b)).toBe(true);
    s.close();
    s = openStore(path);
    expect(s.thread(a)).toMatchObject({
      working: true,
      waitingOn: s.thread(b).title,
      execution: undefined,
    });
    expect(s.questions.deliver(b)).toBe(false);
    clock.mockReturnValue(200);
    const c = s.begin("Direct");
    ready.add(c);
    expect(claim()).toEqual([c]);
    const d = s.begin("Later");
    ready.add(d);
    clock.mockReturnValue(300100);
    s.append(c, done);
    expect(claim()).toEqual([b]);
    expect(s.questions.reply(b, String(q.questionId), "orderId").start).toBe(a);
    expect(claim()).toEqual([]);
    s.append(b, done);
    expect(s.thread(b).wake).toBe(3600000);
    expect(claim()).toEqual([d]);
    s.append(d, done);
    expect(claim()).toEqual([a]);
    s.append(a, done);
    s.close();
    s = openStore(path);
    expect(s.questions.reply(b, String(q.questionId), "other").status).toBe("Already answered");
    expect(claim()).toEqual([]);
    expect(s.messages.inbox(a)).toMatchObject([{ label: "Reply", text: "orderId" }]);
  } finally {
    clock.mockRestore();
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("reject foreign questions, wrong replies and transitive cycles; accept an early reply once", () => {
  const s = openStore(":memory:");
  try {
    const a = s.begin("A"),
      b = s.begin("B", undefined, "fixture", "local", a),
      c = s.begin("C", undefined, "fixture", "local", a),
      d = s.begin("D");
    s.scheduling.claim(new Set([a, b, c, d]));
    expect(() => s.questions.ask(a, d, "?")).toThrow("unavailable");
    const q = s.questions.ask(a, b, "?");
    expect(() => s.questions.reply(c, String(q.questionId), "!")).toThrow("unavailable");
    s.questions.ask(b, c, "?");
    expect(s.questions.ask(c, a, "?").blocked).toContain("Circular");
    s.append(c, done);
    expect(s.thread(c).questionAlert).toContain("Circular");
    s.begin("guidance", c);
    expect(s.thread(c).questionAlert).toBeUndefined();
    expect(s.questions.reply(b, String(q.questionId), "!").status).toBe("Saved");
    expect(s.append(a, done)).toBe(true);
    expect(s.thread(a).execution?.state).toBe("pending");
    expect(s.questions.reply(b, String(q.questionId), "!").status).toBe("Already answered");
  } finally {
    s.close();
  }
});
test("custom deadline and late reply preserve human control", () => {
  const s = openStore(":memory:");
  s.scheduling.update({ ...s.scheduling.limits(), minutes: 2 });
  const clock = vi.spyOn(Date, "now").mockReturnValue(100);
  try {
    const a = s.begin("A"),
      b = s.begin("B", undefined, "fixture", "local", a);
    s.scheduling.claim(new Set([a, b]));
    const q = s.questions.ask(a, b, "?");
    s.append(a, done);
    s.scheduling.update({ ...s.scheduling.limits(), minutes: 15 });
    clock.mockReturnValue(120099);
    expect(s.questions.expire()).toBe(0);
    clock.mockReturnValue(120100);
    expect(s.questions.reply(b, String(q.questionId), "late").status).toBe("Late reply");
    expect(s.thread(a)).toMatchObject({ working: false, execution: undefined });
    expect(s.thread(a).questionAlert).toContain("timed out");
    expect(s.messages.inbox(a)).toMatchObject([{ label: "Late reply" }]);
    s.begin("continue", a);
    expect(s.thread(a).questionAlert).toBeUndefined();
  } finally {
    clock.mockRestore();
    s.close();
  }
});
