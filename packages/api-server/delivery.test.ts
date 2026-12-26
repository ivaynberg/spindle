import { openStore } from "@spindle/conversation-store";
import { expect, test, vi } from "vitest";
import { startDelivery } from "./delivery";

function setup(agent: "fixture" | "codex") {
  const store = openStore(":memory:", "acme");
  const id = store.begin("order export", undefined, agent, "local");
  const task = store.thread(id).task;
  const stop = new AbortController();
  const save = (number: number, title: string) =>
    store.pulls.save(task, {
      repo: "acme/api",
      number,
      title,
      node: String(number),
      state: "Open",
      branch: "export",
      target: "main",
      head: "a",
    });
  save(41, "schema");
  save(82, "stream rows · requires #41");
  vi.useFakeTimers();
  return {
    store,
    task,
    stop,
    save,
    close() {
      stop.abort();
      store.close();
      vi.useRealTimers();
    },
  };
}
test("delivery shares capacity, coalesces updates and checks trust on completion", async () => {
  const { store, task, stop, save, close } = setup("codex");
  try {
    store.scheduling.update({ ...store.scheduling.limits(), codex: 1 });
    const pending = Promise.withResolvers<unknown>();
    const review = vi.fn(() => pending.promise);
    const release = store.scheduling.reserveReview("codex");
    startDelivery(store, vi.fn(), stop.signal, vi.fn(), review);
    await vi.advanceTimersByTimeAsync(800);
    expect(review).not.toHaveBeenCalled();
    release?.();
    await vi.advanceTimersByTimeAsync(800);
    expect(review).toHaveBeenCalledTimes(1);
    save(82, "new API");
    save(82, "latest API");
    await vi.advanceTimersByTimeAsync(1600);
    expect(review).toHaveBeenCalledTimes(1);
    store.replaceTrust(store.trust().revision, []);
    pending.resolve({ edges: [], reason: "old review" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.delivery.get(task)?.status).toBe("failed");
    expect(store.delivery.get(task)?.revision).toBe(0);
    expect(store.scheduling.reserveReview("codex")).toBeDefined();
  } finally {
    close();
  }
});
test.each([
  ["yes", 0],
  ["no", 1],
] as const)("answer %s selects the correct prerequisite", async (answer, from) => {
  const { store, task, save, stop, close } = setup("fixture");
  try {
    save(96, "web requires #41 · await API?");
    startDelivery(store, vi.fn(), stop.signal, vi.fn());
    await vi.advanceTimersByTimeAsync(800);
    const question = store.delivery.get(task);
    if (question?.status !== "question") throw Error("Missing question");
    store.delivery.act({ version: question.version, action: "answer", task, answer });
    await vi.advanceTimersByTimeAsync(800);
    expect(store.delivery.get(task)?.edges).toEqual([
      [0, 1],
      [from, 2],
    ]);
  } finally {
    close();
  }
});
