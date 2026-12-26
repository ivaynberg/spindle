import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { proposeRecovery } from "@spindle/delivery";
import { expect, test } from "vitest";
import { openStore } from "./index";

test("task transcript survives restart, rejects stale answers and cannot modify PRs or reopen threads", () => {
  const home = mkdtempSync(join(tmpdir(), "plan-"));
  const file = join(home, "db");
  let store = openStore(file);
  try {
    const id = store.begin("test");
    store.append(id, { kind: "done", summary: "finished" });
    store.mark(id, true);
    const task = store.thread(id).task;
    const save = (n: number, state: "Open" | "Merged" = "Open") =>
      store.pulls.save(task, {
        node: `n${n}`,
        head: "a",
        repo: "org/repo",
        number: n,
        title: "pr",
        state,
        branch: `p${n}`,
        target: "main",
      });
    save(1);
    save(2);
    const plan = () => {
      const p = store.delivery.get(task);
      if (!p) throw Error("Expected plan");
      return p;
    };
    const version = plan().version;
    save(3);
    expect(store.delivery.result(task, version, { edges: [], reason: "old" })).toBe(false);
    store.delivery.result(task, plan().version, { edges: [], reason: "flag", question: "Gated?" });
    const answer = { task, version: plan().version, action: "answer" as const, answer: "yes" };
    store.close();
    store = openStore(file);
    expect(store.list()[0].planStatus).toBe("question");
    store.delivery.act(answer);
    expect(() => store.delivery.act(answer)).toThrow();
    store.delivery.result(task, plan().version, { reason: "gated", edges: [] });
    const before = store.pulls.list(task);
    store.delivery.act({ task, action: "approve", version: plan().version });
    expect(store.pulls.list(task)).toEqual(before);
    for (const n of [1, 2, 3]) save(n, "Merged");
    expect(plan().status).toBe("complete");
    expect(plan().entries.some((e) => e.text === "yes")).toBe(true);
    expect(store.thread(id).settled).toBe(true);
    save(4);
    expect(plan().status).toBe("checking");
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a lone closure survives restart until explicit abandonment, with history retained", () => {
  const home = mkdtempSync(join(tmpdir(), "recovery-"));
  const file = join(home, "db");
  let store = openStore(file);
  try {
    const id = store.begin("demo");
    store.append(id, { kind: "done", summary: "finished" });
    store.mark(id, true);
    const task = store.thread(id).task;
    const pull = {
      node: "pr",
      repo: "org/repo",
      head: "a",
      branch: "b",
      number: 1,
      title: "PR",
      target: "main",
      state: "Closed" as const,
    };
    store.pulls.save(task, pull);
    function proposal() {
      const current = store.delivery.get(task);
      if (!current) throw Error();
      return proposeRecovery(current, { node: pull.node });
    }
    const stale = proposal();
    store.pulls.save(task, { ...pull, head: "b" });
    expect(() => store.delivery.approveRecovery(task, stale)).toThrow(/changed/);
    expect(store.list()[0].delivery?.closed).toBe(1);
    store.delivery.approveRecovery(task, proposal());
    store.close();
    store = openStore(file);
    expect(store.list()[0].delivery).toBeUndefined();
    expect(store.pulls.list(task)[0].state).toBe("Closed");
    expect(store.delivery.get(task)?.resolutions).toEqual([{ node: "pr" }]);
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});
