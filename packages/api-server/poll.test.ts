import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { PullHistory } from "@spindle/api-contracts";
import { openStore } from "@spindle/conversation-store";
import { expect, test, vi } from "vitest";
import { interval, monitor } from "./poll";

type Pull = PullHistory["items"][number];
const base: Pull = {
  node: "n1",
  number: 1,
  repo: "acme/web",
  state: "Open",
  branch: "orders",
  target: "main",
  head: "a".repeat(40),
  title: "CSV",
};
const signals: Pull["signals"] = [
  { id: "run", kind: "check", state: "failed", label: "integration", at: "2026-12-24", url: "" },
  { id: "comment", kind: "comment", state: "open", label: "maya", at: "2026-12-24", url: "" },
  { id: "review", kind: "review", state: "APPROVED", label: "maya", at: "2026-12-24", url: "" },
];
test("replay across restart records each notice once and leaves thread state untouched", async () => {
  const home = mkdtempSync("/tmp/spindle5d-"),
    file = join(home, "store");
  let store = openStore(file, "acme");
  try {
    const id = store.begin("Orders");
    store.applyTitles(id, { thread: "Orders", task: "Orders" });
    store.append(id, { kind: "done", summary: "ready" });
    const before = store.thread(id),
      history = store.history(id),
      task = before.task;
    store.pulls.save(task, base);
    const read = vi.fn(
      async () => new Map([[base.node, { ...base, signals, checkedAt: Date.now() }]]),
    );
    const controller = new AbortController();
    await monitor(store, vi.fn(), controller.signal, read).tick();
    controller.abort();
    const first = store.pulls.takeNotice();
    expect(first?.label).toBe("Checks failed");
    expect(store.pulls.takeNotice()).toBeNull();
    if (first) store.pulls.acknowledgeNotice(first.token);
    const second = store.thread(store.begin("Also linked")).task;
    store.pulls.save(second, { ...base, signals, checkedAt: Date.now() });
    expect(store.pulls.takeNotice()?.label).toBe("Review comment left"); // dropped transport before acknowledgement
    store.pulls.updatePolling({ revision: 0, seconds: 60 });
    store.close();
    store = openStore(file);
    expect(store.pulls.polling()).toEqual({ seconds: 60, revision: 1 });
    expect(() => store.pulls.updatePolling({ revision: 0, seconds: 0 })).toThrow();
    const next = new AbortController();
    const poll = monitor(store, vi.fn(), next.signal, read);
    await poll.tick();
    expect(read).toHaveBeenCalledTimes(1);
    await poll.tick(task);
    next.abort();
    expect(read).toHaveBeenCalledTimes(2);
    const comment = store.pulls.takeNotice();
    expect(comment?.label).toBe("Review comment left");
    if (comment) store.pulls.acknowledgeNotice(comment.token);
    expect(store.pulls.takeNotice()).toBeNull();
    expect(store.pulls.list(task)[0].signals).toEqual(signals);
    expect(store.history(id)).toEqual(history);
    expect(store.thread(id)).toEqual(before);
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});
test("adaptive polling, batches, trust removal, closed PRs and manual mode", async () => {
  const store = openStore(":memory:", "acme"),
    stop = new AbortController();
  try {
    const task = store.thread(store.begin("Batch")).task;
    for (let number = 1; number <= 27; number++)
      store.pulls.save(task, {
        ...base,
        node: `n${number}`,
        number,
        state: number === 27 ? "Closed" : "Open",
      });
    const read = vi.fn(
      async (ids: string[]) =>
        new Map(
          ids.map((node) => [
            node,
            { ...base, node, number: Number(node.slice(1)), checkedAt: Date.now() },
          ]),
        ),
    );
    const poll = monitor(store, vi.fn(), stop.signal, read);
    await poll.tick();
    expect(read.mock.calls.map(([ids]) => ids.length)).toEqual([25, 1]);
    store.pulls.updatePolling({ revision: 0, seconds: 0 });
    await poll.tick(task);
    store.pulls.updatePolling({ revision: 1, seconds: 30 });
    store.replaceTrust(store.trust().revision, []);
    await poll.tick(task);
    expect(read).toHaveBeenCalledTimes(2);
    expect(interval(-1, base)).toBe(120000);
    expect(interval(-1, { ...base, state: "Queued" })).toBe(30000);
    expect(interval(-1, { ...base, signals: [{ ...signals[0], state: "pending" }] })).toBe(30000);
  } finally {
    stop.abort();
    store.close();
  }
});
test("failed batches do not block later reads and manual mode interrupts the next batch", async () => {
  const store = openStore(":memory:", "acme"),
    stop = new AbortController();
  try {
    const task = store.thread(store.begin("Batch")).task;
    for (let number = 1; number <= 26; number++)
      store.pulls.save(task, { ...base, node: `n${number}`, number });
    const read = vi.fn(
      async (ids: string[]) =>
        new Map(
          ids.map((node) => [
            node,
            { ...base, node, number: Number(node.slice(1)), checkedAt: Date.now() },
          ]),
        ),
    );
    read.mockRejectedValueOnce(Error("unavailable"));
    const poll = monitor(store, vi.fn(), stop.signal, read);
    await poll.tick();
    expect(read).toHaveBeenCalledTimes(2);
    expect(store.pulls.list(task).filter(poll.stale)).toHaveLength(25);
    await poll.tick(task);
    expect(read).toHaveBeenCalledTimes(3);
    const paused = vi.fn(async () => {
      store.pulls.updatePolling({ revision: 0, seconds: 0 });
      return new Map<string, Pull>();
    });
    await monitor(store, vi.fn(), stop.signal, paused).tick(task);
    expect(paused).toHaveBeenCalledTimes(1);
  } finally {
    stop.abort();
    store.close();
  }
});
test("an in-flight read cannot replace a newer PR head", async () => {
  const store = openStore(":memory:", "acme"),
    stop = new AbortController();
  try {
    const task = store.thread(store.begin("Race")).task;
    store.pulls.save(task, base);
    const next = { ...base, head: "b".repeat(40) };
    const poll = monitor(store, vi.fn(), stop.signal, async () => {
      store.pulls.save(task, next);
      return new Map([[base.node, { ...base, signals }]]);
    });
    await poll.tick();
    expect(store.pulls.current(task, base)?.head).toBe(next.head);
    expect(store.pulls.takeNotice()).toBeNull();
  } finally {
    stop.abort();
    store.close();
  }
});
test("refresh reconciles every task linked to a PR and discards a late success", async () => {
  const store = openStore(":memory:", "acme"),
    stop = new AbortController();
  try {
    const tasks = ["A", "B"].map((name) => store.thread(store.begin(name)).task);
    for (const task of tasks) store.pulls.save(task, base);
    const late = Promise.withResolvers<Map<string, Pull>>();
    const changed: Pull = { ...base, head: "b".repeat(40), checkedAt: 2, signals };
    const read = vi.fn(async () => new Map([[base.node, changed]]));
    read.mockRejectedValueOnce(Error("offline")).mockReturnValueOnce(late.promise);
    const poll = monitor(store, vi.fn(), stop.signal, read);
    const refresh = (task: string) => poll.refresh([{ task, pull: base }]);
    await expect(refresh(tasks[0])).rejects.toThrow();
    expect(poll.stale(base)).toBe(true);
    const delayed = refresh(tasks[0]);
    await refresh(tasks[1]);
    late.resolve(new Map([[base.node, { ...base, checkedAt: 3, signals: [] }]]));
    expect(await delayed).toBe(false);
    for (const task of tasks) {
      const [p] = store.pulls.list(task);
      expect(poll.stale(p)).toBe(false);
      expect(p.head).toBe(changed.head);
      expect(p.signals).toEqual(signals);
    }
  } finally {
    stop.abort();
    store.close();
  }
});

test("a superseded refresh cannot authorize closed PR recovery while a newer read is pending", async () => {
  const store = openStore(":memory:", "acme"),
    stop = new AbortController();
  try {
    const task = store.thread(store.begin("Recovery")).task;
    const pull = { ...base, state: "Closed" as const };
    store.pulls.save(task, pull);
    const first = Promise.withResolvers<Map<string, Pull>>();
    const second = Promise.withResolvers<Map<string, Pull>>();
    const read = vi.fn(() => second.promise).mockReturnValueOnce(first.promise);
    const poll = monitor(store, vi.fn(), stop.signal, read);
    const stale = poll.refresh([{ task, pull }]);
    const latest = poll.refresh([{ task, pull }]);
    first.resolve(new Map([[base.node, base]]));
    expect(await stale).toBe(false);
    second.resolve(new Map([[base.node, base]]));
    expect(await latest).toBe(true);
    expect(store.pulls.current(task, pull)?.state).toBe("Open");
  } finally {
    stop.abort();
    store.close();
  }
});

test("only a read started after submission can unlock another manual confirmation", async () => {
  const store = openStore(":memory:", "acme");
  const stop = new AbortController();
  try {
    const task = store.thread(store.begin("Manual")).task;
    store.pulls.save(task, base);
    const { merges } = store;
    const first = merges.begin(task, base, 1);
    const read = vi.fn(async () => new Map([[base.node, base]]));
    const poll = monitor(store, vi.fn(), stop.signal, read);
    const refresh = () => poll.refresh([{ task, pull: base }]);
    const stale = refresh();
    merges.sent(base.node);
    await stale;
    expect(merges.get(base.node)?.outcome).toBe("Unverified");
    await refresh();
    expect(merges.get(base.node)?.outcome).toBe("Not merged");
    merges.begin(task, base, 1);
    merges.sent(base.node);
    merges.observe(base, first);
    expect(merges.get(base.node)?.outcome).toBe("Unverified");
    read.mockResolvedValue(new Map([[base.node, { ...base, state: "Merged" }]]));
    await refresh();
    expect(merges.get(base.node)?.outcome).toBe("Merged");
    expect(merges.pending()).toEqual([]);
  } finally {
    stop.abort();
    store.close();
  }
});

test.each(["Queued", "Merged"] as const)(
  "does not credit a different head or target as %s",
  (state) => {
    const store = openStore(":memory:", "acme");
    try {
      const task = store.thread(store.begin("Confirm exact head")).task;
      for (const patch of [{ head: "b".repeat(40) }, { target: "release" }]) {
        const id = store.merges.begin(task, base, 1);
        store.merges.sent(base.node);
        store.merges.observe({ ...base, state, ...patch }, id);
        expect(store.merges.get(base.node)?.outcome).toBe("Changed");
      }
    } finally {
      store.close();
    }
  },
);
