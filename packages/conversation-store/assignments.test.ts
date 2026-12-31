import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Decision, Destination } from "@spindle/assignments";
import { expect, test } from "vitest";
import { openStore } from "./index";

type Store = ReturnType<typeof openStore>;
const current: Destination = { kind: "current" };
const fresh = (title: string): Destination => ({ kind: "new", title });
function propose(s: Store, id: string, key: string, version = 1, count = 2) {
  return s.assignments.command(id, [
    "propose",
    JSON.stringify({
      plan: "Plan",
      key,
      version,
      jobs: Array.from({ length: count }, (_, i) => ({
        title: `Worker ${i}`,
        brief: `Check ${i}`,
      })),
    }),
  ]);
}
function approve(s: Store, id: string, dest: Destination[], always = false) {
  const d: Decision = {
    op: "approve",
    batch: s.assignments.board(id).batches[0].id,
    always,
    notify: "all",
    routes: dest.map((destination) => ({ destination, grants: [] })),
  };
  return s.assignments.decide(id, d).starts;
}
test("denial, stale plan, rollback, recovery before activation and one ticket per assignment", () => {
  const home = mkdtempSync("/tmp/spindle-4f-"),
    path = join(home, "db");
  let s = openStore(path);
  try {
    const id = s.begin("Plan"),
      task = s.thread(id).task;
    s.append(id, { kind: "done", summary: "OK" });
    s.documents.write(task, "Plan", "first");
    propose(s, id, "deny");
    s.assignments.decide(id, { op: "deny", batch: s.assignments.board(id).batches[0].id });
    expect(propose(s, id, "deny").value).toMatchObject({ status: "Denied" });
    expect(() => s.assignments.command(id, ["policy", "Automatically"])).toThrow();
    propose(s, id, "stale");
    s.documents.write(task, "Plan", "second", 1);
    expect(approve(s, id, [current, current], true)).toEqual([id]);
    expect(s.assignments.board(id).policy).toBe("Ask me first");
    s.append(id, { kind: "done", summary: "OK" });
    propose(s, id, "new", 2);
    expect(() => approve(s, id, [current, fresh(s.thread(id).taskTitle)])).toThrow();
    expect(s.list()).toHaveLength(1);
    s.close();
    s = openStore(path);
    const ids = approve(s, id, [current, current], true);
    expect(ids).toHaveLength(2);
    s.close();
    s = openStore(path);
    expect(propose(s, id, "new", 2).starts).toEqual([]);
    expect(() => approve(s, id, [current, current])).toThrow();
    expect(s.scheduling.claim(new Set(ids)).map((j) => j.id)).toEqual(ids);
    expect(s.scheduling.claim(new Set(ids))).toEqual([]);
    for (const worker of ids) expect(s.history(worker)).toHaveLength(1);
    expect(propose(s, id, "auto", 2).starts).toHaveLength(2);
    s.assignments.decide(id, { op: "policy", policy: "Never" });
    expect(propose(s, id, "never", 2).value).toMatchObject({ status: "Denied" });
  } finally {
    s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
test("ancestry is directional, private requests are version checked, existing tasks isolate grants", () => {
  const s = openStore(":memory:");
  try {
    const p = s.begin("Planner"),
      other = s.begin("Existing"),
      task = s.thread(p).task,
      a = s.assignments;
    s.documents.write(task, "Plan", "requirements");
    s.documents.write(task, "Private", "one");
    a.decide(p, { op: "visibility", name: "Private", value: "Private" });
    propose(s, p, "first", 1, 4);
    const [child, peer, sibling, isolated] = approve(s, p, [
      fresh("A"),
      fresh("A"),
      fresh("B"),
      { kind: "existing", task: s.thread(other).task, title: s.thread(other).taskTitle },
    ]);
    const read = (id: string, src: string, name = "Plan") =>
      a.command(id, ["read", src, name]).value;
    expect(read(isolated, task)).toMatchObject({ body: "requirements" });
    expect(() => read(other, task)).toThrow();
    expect(s.thread(child).task).toEqual(s.thread(peer).task);
    const mid = s.thread(child).task;
    s.documents.write(mid, "Plan", "local");
    propose(s, child, "nested", 1, 1);
    const [deep] = approve(s, child, [fresh("Nested")]);
    expect(read(deep, task)).toMatchObject({ body: "requirements" });
    a.decide(p, {
      op: "access",
      worker: child,
      name: "Plan",
      version: 1,
      mode: "Not shared",
      wholeTask: true,
    });
    expect(() => read(deep, task)).toThrow();
    expect(() => read(peer, task)).toThrow();
    expect(read(sibling, task)).toMatchObject({ body: "requirements" });
    a.decide(p, {
      op: "access",
      worker: child,
      name: "Plan",
      version: 1,
      mode: "Inherited",
      wholeTask: true,
    });
    expect(() => read(sibling, mid)).toThrow();
    expect(() => read(p, mid)).toThrow();
    expect(() => read(deep, task, "Private")).toThrow();
    a.command(deep, ["request", task, "Private", "Why"]);
    const req = a.board(deep).requests[0];
    s.experimental.update({ ...s.experimental.settings(), decisionInbox: true });
    expect(s.decisions.list().requests).toContainEqual({
      id: req.id,
      thread: deep,
      label: "Document access · Private",
      answer: null,
    });
    s.documents.write(task, "Private", "two", 1);
    const answer: Decision = { op: "answer", request: req.id, version: 1, action: "copy" };
    expect(() => a.decide(deep, answer)).toThrow("changed");
    a.decide(deep, { ...answer, version: 2 });
    s.documents.write(task, "Private", "three", 2);
    expect(read(deep, task, "Private")).toMatchObject({ body: "two" });
    expect(() => a.command(deep, ["write", task, "Private", "3", "oops"])).toThrow();
    expect(s.append(deep, { kind: "done", summary: "ok" })).toBe(true);
    expect(a.board(child).origin?.thread).toBe(p);
    s.purgeTask(task);
    expect(a.board(deep).shared.map((d) => d.source)).not.toContain(task);
  } finally {
    s.close();
  }
});
test("worker reports are scoped, wake the planner and protect revised results from stale acceptance", () => {
  const s = openStore(":memory:");
  try {
    const p = s.begin("Plan"),
      a = s.assignments;
    s.documents.write(s.thread(p).task, "Plan", "contents");
    propose(s, p, "go");
    const [x, y] = approve(s, p, [current, current]);
    s.append(p, { kind: "done", summary: "ok" });
    expect(a.command(x, ["complete", "passed"]).starts).toEqual([]);
    expect(() => a.command(y, ["accept", x, "2"])).toThrow();
    expect(a.command(y, ["complete", "also passed"]).starts).toEqual([p]);
    a.command(p, ["revise", x, "2", "retry"]);
    expect(() => a.command(p, ["accept", x, "2"])).toThrow();
    expect(a.board(p).batches[0].jobs[0].state).toBe("Changes requested");
    expect(s.documents.read(s.thread(p).task, "Plan").version).toBe(1);
  } finally {
    s.close();
  }
});
test("a queued worker cannot start against a superseded plan", () => {
  const s = openStore(":memory:");
  try {
    const planner = s.begin("Plan"),
      task = s.thread(planner).task;
    s.scheduling.update({ ...s.scheduling.limits(), fixture: 1 });
    s.scheduling.claim(new Set([planner]));
    s.documents.write(task, "Plan", "first");
    propose(s, planner, "delay", 1, 1);
    const [id] = approve(s, planner, [current]);
    expect(s.scheduling.claim(new Set([id]))).toEqual([]);
    s.documents.write(task, "Plan", "changed", 1);
    s.append(planner, { kind: "done", summary: "OK" });
    expect(s.scheduling.claim(new Set([id]))).toEqual([]);
    expect(s.assignments.board(planner).batches[0].jobs[0].state).toBe("Plan changed");
    expect(s.thread(id).execution).toBeUndefined();
  } finally {
    s.close();
  }
});
test("lifecycle reservations roll back destination creation and wakeups stay scoped", () => {
  const s = openStore(":memory:");
  try {
    const id = s.begin("Plan"),
      other = s.begin("Existing"),
      task = s.thread(id).task,
      a = s.assignments;
    s.documents.write(task, "Plan", "first");
    propose(s, id, "guard", 1, 1);
    const approveExisting: Decision = {
      op: "approve",
      batch: a.board(id).batches[0].id,
      notify: "all",
      always: false,
      routes: [
        {
          destination: {
            kind: "existing",
            title: s.thread(other).taskTitle,
            task: s.thread(other).task,
          },
          grants: [],
        },
      ],
    };
    const guard = (t: string) => {
      if (t === other) throw Error("Workspace busy");
    };
    expect(() => a.decide(id, approveExisting, guard)).toThrow("busy");
    expect(s.list()).toHaveLength(2);
    const [worker] = a.decide(id, approveExisting).starts;
    expect(() => a.command(worker, ["request", task, "Missing", "Please"])).toThrow(
      "Check the source",
    );
    s.append(id, { kind: "done", summary: "OK" });
    s.mark(id, true, []);
    expect(a.command(worker, ["complete", "ready"]).starts).toEqual([]);
    s.mark(id, false, []);
    expect(a.command(other, ["status"]).starts).toEqual([]);
    expect(s.thread(id).working).toBe(false);
  } finally {
    s.close();
  }
});
