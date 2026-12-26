import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";
import { expect, test, vi } from "vitest";
import { runner } from "./index";

test("shutdown leaves a fixture recoverable without double emission", async () => {
  const store = openStore(":memory:");
  const id = store.begin("Hello");
  const first = runner(store, ".", () => {});
  const second = runner(store, ".", () => {});
  try {
    first.start(id);
    await vi.waitFor(() => expect(store.history(id).length).toBeGreaterThan(1), { timeout: 2000 });
    first.close();
    second.start(id);
    await vi.waitFor(() => expect(store.list()[0].working).toBe(false), { timeout: 4000 });
    expect(store.history(id).filter((e) => e.activity.kind === "toolEnd")).toHaveLength(2);
    expect(store.list()[0].working).toBe(false);
  } finally {
    first.close();
    second.close();
    store.close();
  }
});
const live = process.env.SPINDLE_LIVE;
test.skipIf(live !== "codex" && live !== "claude")(
  "live session resumes and replaces missing provider id",
  async () => {
    const home = mkdtempSync(join(tmpdir(), "spindle-live-"));
    const path = join(home, "test.sqlite");
    let id: string | undefined,
      model = "",
      provider = "";
    try {
      for (const mode of ["first", "resume", "fallback"]) {
        const store = openStore(path);
        const turns = runner(store, join(home, "threads"), () => {});
        try {
          if (mode === "fallback" && id) store.identify(id, randomUUID(), model);
          id = store.begin(
            mode === "first"
              ? "Respond with exactly APRICOT42. Do not use tools."
              : "Repeat the previous code exactly. No tools.",
            id,
            live === "codex" ? "codex" : "claude",
          );
          const cursor = store.history(id).length;
          turns.start(id);
          await vi.waitFor(() => expect(store.list()[0].working).toBe(false), {
            timeout: 90000,
            interval: 100,
          });
          const answer = store
            .history(id, cursor)
            .map(({ activity: a }) => (a.kind === "delta" ? a.text : ""))
            .join("");
          expect(answer.trim()).toBe("APRICOT42");
          const session = store.session(id);
          expect(session.model).toBeTruthy();
          expect(session.providerId).toBeTruthy();
          if (mode === "first") {
            model = session.model;
            provider = session.providerId ?? "";
          }
          expect(session.model).toBe(model);
          if (mode === "resume") expect(session.providerId).toBe(provider);
          if (mode === "fallback") expect(session.providerId).not.toBe(provider);
        } finally {
          turns.close();
          store.close();
        }
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  },
  280000,
);
test("a malformed history is isolated to its thread", async () => {
  const store = openStore(":memory:");
  const id = store.begin("test");
  const history = vi.spyOn(store, "history").mockImplementationOnce(() => {
    throw Error("decode failed");
  });
  const turns = runner(store, ".", () => {});
  try {
    turns.start(id);
    await vi.waitFor(() => expect(store.list()[0].working).toBe(false));
    expect(history(id).at(-1)?.activity.kind).toBe("failure");
  } finally {
    turns.close();
    store.close();
  }
});

test.each(["retry", "complete"] as const)(
  "uncertain effects stay paused until verified: %s",
  async (decision) => {
    const home = mkdtempSync(join(tmpdir(), "spindle-reconcile-"));
    const path = join(home, "db");
    let store = openStore(path);
    const id = store.begin("commit fix", undefined, "claude", "opus");
    store.scheduling.claim(new Set([id]));
    store.dispatch(id);
    store.identify(id, "saved", "opus");
    store.close();
    store = openStore(path);
    const turns = runner(store, home, () => {});
    try {
      turns.start(id);
      turns.start(id);
      await vi.waitFor(() => expect(store.thread(id).execution?.state).toBe("review"));
      const ticket = Number(store.thread(id).execution?.ticket);
      expect(store.history(id)).toHaveLength(1);
      expect(store.scheduling.claim(new Set([id]))).toEqual([]);
      store.scheduling.resolve(id, ticket, "check");
      turns.start(id);
      await vi.waitFor(() => expect(store.thread(id).execution?.state).toBe("review"));
      expect(store.history(id)).toHaveLength(1);
      expect(() => store.scheduling.resolve(id, ticket, "retry")).toThrow("changed");
      store.scheduling.resolve(id, Number(store.thread(id).execution?.ticket), decision);
      expect(() => store.scheduling.resolve(id, ticket, "retry")).toThrow("changed");
      expect(store.history(id).filter((e) => e.activity.kind === "user")).toHaveLength(
        decision === "retry" ? 2 : 1,
      );
      expect(store.thread(id).working).toBe(decision === "retry");
      if (decision === "retry") {
        expect(store.session(id)).toMatchObject({
          dispatched: false,
          model: "opus",
          providerId: undefined,
        });
        expect(store.scheduling.claim(new Set([id]))).toHaveLength(1);
        expect(store.scheduling.claim(new Set([id]))).toHaveLength(0);
      }
    } finally {
      await turns.close();
      store.close();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

test("restart consumes a persisted stop without replay or automatic queue delivery", async () => {
  const home = mkdtempSync(join(tmpdir(), "stop-turn-"));
  const path = join(home, "stop.sqlite");
  let store = openStore(path);
  try {
    const id = store.begin("first");
    store.scheduling.claim(new Set([id]));
    const ticket = Number(store.thread(id).execution?.ticket);
    store.append(id, { kind: "delta", text: "partial" });
    store.append(id, { kind: "toolStart", callId: "t", category: "read", name: "Inspect" });
    const items = [
      { id: "one", text: "one" },
      { id: "two", text: "two" },
    ];
    store.replaceQueue(id, { ...store.queue(id), items });
    expect(store.cancellation.request(id, ticket, 0)).toBe(true);
    expect(store.cancellation.request(id, ticket, 0)).toBe(false);
    store.close();
    store = openStore(path);
    expect(store.scheduling.claim(new Set([id]))).toEqual([]);
    const turns = runner(store, home, () => {});
    turns.start(id);
    expect(store.thread(id).working).toBe(false);
    expect(store.history(id).map((e) => e.activity.kind)).toEqual([
      "user",
      "delta",
      "toolStart",
      "failure",
    ]);
    expect(store.history(id).at(-1)?.activity).toMatchObject({ stopped: true });
    expect(store.queue(id)).toMatchObject({ held: true, paused: true, items });
    store.begin("fresh", id);
    store.scheduling.claim(new Set([id]));
    expect(turns.stopTurn(id, ticket)).toBe(false);
    expect(() => store.resumeQueue(id, store.queue(id).revision)).toThrow();
    expect(store.append(id, { kind: "done", summary: "fresh" })).toBe(false);
    const { revision } = store.queue(id);
    store.resumeQueue(id, revision);
    expect(() => store.resumeQueue(id, revision)).toThrow();
    expect(store.history(id).at(-1)?.activity).toMatchObject({ kind: "user", text: "one\n\ntwo" });
    await turns.close();
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a stop holds its own slot until exit and leaves other threads running", async () => {
  const store = openStore(":memory:");
  const turns = runner(store, ".", () => {});
  try {
    store.scheduling.update({ ...store.scheduling.limits(), fixture: 2 });
    const [a, b, c] = ["first", "second", "third"].map((s) => store.begin(s));
    for (const id of [a, b, c]) turns.start(id);
    const ticket = Number(store.thread(a).execution?.ticket);
    expect(turns.stopTurn(b, ticket)).toBe(false);
    expect(turns.stopTurn(a, ticket)).toBe(true);
    expect(store.thread(a).execution?.stopping).toBe(true);
    expect(store.thread(c).execution?.state).toBe("pending");
    await vi.waitFor(() => expect(store.thread(a).working).toBe(false), { timeout: 2000 });
    expect(store.thread(b).execution?.state).toBe("running");
    expect(store.thread(c).execution?.state).toBe("running");
  } finally {
    await turns.close();
    store.close();
  }
});
