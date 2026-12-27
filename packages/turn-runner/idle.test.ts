import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";
import type { Turn } from "@spindle/session-recovery";
import { afterEach, expect, test, vi } from "vitest";
import { runner } from "./index";

const adapter = vi.hoisted(() => ({ commands: vi.fn(), run: vi.fn(), close: vi.fn() }));
vi.mock("@spindle/agent-codex", () => ({ codex: () => adapter }));
vi.mock("@spindle/agent-claude", () => ({ claude: () => adapter }));
const noop = () => {};
const minute = 60000;
function setup(used = 80, limit: number | null = 100, agent: "codex" | "claude" = "codex") {
  const dir = mkdtempSync(join(tmpdir(), "spindle-idle-"));
  const path = join(dir, "test.sqlite");
  const store = openStore(path);
  const turns = runner(store, dir, noop);
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now - 15 * minute);
  const id = store.begin("Keep my history", undefined, agent);
  store.identify(id, "remote", "model");
  store.append(id, { kind: "delta", text: "Original reply" });
  store.append(id, { kind: "usage", used, limit: limit ?? undefined });
  store.append(id, { kind: "done", summary: "ok" });
  clock.mockReturnValue(now);
  expect(store.idle.candidates()).toEqual([]);
  store.idle.update({ revision: 0, enabled: true });
  adapter.commands.mockResolvedValue({ names: ["compact"] });
  return { dir, path, store, turns, id, clock, now };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
test.each([
  [79, 100],
  [90, null],
] as const)("skips incomplete or low usage %i / %s", async (used, limit) => {
  const { store, turns, dir } = setup(used, limit);
  try {
    await turns.compactIdle(noop);
    expect(adapter.commands).not.toHaveBeenCalled();
  } finally {
    await turns.close();
    store.close();
    rmSync(dir, { recursive: true });
  }
});
test("unsupported Claude commands and a user prompt during discovery block dispatch", async () => {
  const { store, turns, id, dir, clock, now } = setup(80, 100, "claude");
  try {
    clock.mockReturnValue(now - 1);
    expect(store.idle.candidates()).toEqual([]);
    clock.mockReturnValue(now);
    adapter.commands.mockResolvedValueOnce({ names: [] });
    await turns.compactIdle(noop);
    expect(adapter.commands).toHaveBeenCalledOnce();
    expect(adapter.run).not.toHaveBeenCalled();
    const check = turns.compactIdle(noop);
    store.begin("New prompt", id);
    await check;
    expect(adapter.run).not.toHaveBeenCalled();
    expect(store.history(id).at(-1)?.activity).toMatchObject({ text: "New prompt" });
  } finally {
    await turns.close();
    store.close();
    rmSync(dir, { recursive: true });
  }
});
test("reserves spare capacity only and suppresses repeat attempts even after failure", async () => {
  const { store, turns, id, dir, clock, now } = setup();
  try {
    const other = store.begin("Normal work", undefined, "codex");
    expect(store.idle.candidates()).toEqual([]);
    store.append(other, { kind: "done", summary: "ok" });
    adapter.run.mockRejectedValueOnce(Error("rejected"));
    await turns.compactIdle(noop);
    await vi.waitFor(() => expect(store.thread(id).working).toBe(false));
    expect(store.history(id).at(-1)?.activity.kind).toBe("failure");
    clock.mockReturnValue(now + 30 * minute);
    await turns.compactIdle(noop);
    expect(adapter.run).toHaveBeenCalledOnce();
  } finally {
    await turns.close();
    store.close();
    rmSync(dir, { recursive: true });
  }
});
test("restart reconciles an acknowledged request without replay and promotes queued input exactly once", async () => {
  const { dir, path, store, turns, id } = setup();
  const pending = Promise.withResolvers<void>();
  adapter.run.mockImplementationOnce((turn: Turn) => {
    turn.identify("remote", "model", "turn1");
    return pending.promise;
  });
  await turns.compactIdle(noop);
  await turns.compactIdle(noop);
  expect(adapter.run).toHaveBeenCalledOnce();
  expect(store.thread(id).working).toBe(true);
  expect(store.history(id).some((e) => e.activity.kind === "compacted")).toBe(false);
  store.replaceQueue(id, { ...store.queue(id), items: [{ id: "q", text: "Next question" }] });
  await turns.close();
  pending.resolve();
  store.close();
  const reopened = openStore(path);
  const next = runner(reopened, dir, noop);
  try {
    expect(reopened.idle.policy().enabled).toBe(true);
    expect(() => reopened.idle.update({ revision: 0, enabled: false })).toThrow();
    adapter.run.mockImplementationOnce(async (turn: Turn) =>
      turn.emit({ kind: "compacted", manual: true }),
    );
    next.start(id);
    await vi.waitFor(() => expect(reopened.thread(id).working).toBe(false));
    expect(adapter.run.mock.calls.map(([turn]) => [turn.prompt, turn.dispatched])).toEqual([
      ["/compact", false],
      ["/compact", true],
      ["Next question", false],
    ]);
    expect(adapter.run.mock.calls[1][0].turnId).toBe("turn1");
    const history = reopened.history(id).map((e) => e.activity);
    expect(history.filter((a) => a.kind === "compacted")).toEqual([
      { kind: "compacted", manual: false },
    ]);
    expect(history[0]).toMatchObject({ text: "Keep my history" });
    expect(history[1]).toMatchObject({ text: "Original reply" });
  } finally {
    await next.close();
    reopened.close();
    rmSync(dir, { recursive: true });
  }
});
test("a snooze or new sibling message postpones compaction until quiet again", async () => {
  const { store, turns, id, dir, clock, now } = setup();
  try {
    const [candidate] = store.idle.candidates();
    store.snooze(id, now + minute);
    expect(store.idle.claim(candidate)).toBe(false);
    clock.mockReturnValue(now + minute);
    expect(store.idle.candidates()).toEqual([candidate]);
    const sender = store.begin("Related work", undefined, "fixture", "local", id);
    store.messages.send(sender, id, "The report is ready.");
    expect(store.idle.candidates()).toEqual([]);
    clock.mockReturnValue(now + 16 * minute);
    expect(store.idle.claim(candidate)).toBe(false);
    expect(store.idle.candidates()).toEqual([{ id, position: candidate.position + 1 }]);
  } finally {
    await turns.close();
    store.close();
    rmSync(dir, { recursive: true });
  }
});
