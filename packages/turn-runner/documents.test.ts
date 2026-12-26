import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";
import type { Turn } from "@spindle/session-recovery";
import { expect, test, vi } from "vitest";
import { runner } from "./index";

const run = vi.hoisted(() => vi.fn<(turn: Turn) => Promise<void>>());
vi.mock("@spindle/agent-claude", () => ({ claude: () => ({ run, close: async () => {} }) }));

test("publication does not interrupt a turn and only acknowledged input advances the reader", async () => {
  const home = mkdtempSync(join(tmpdir(), "4d-"));
  const store = openStore(":memory:");
  const turns = runner(store, home, () => {});
  const id = store.begin("check", undefined, "claude", "opus");
  const task = store.thread(id).task;
  const docs = store.documents;
  docs.write(task, "plan.md", "5%");
  docs.subscribe(id, task, "plan.md", 1);
  const finish = Promise.withResolvers<void>();
  run.mockImplementationOnce(async (turn) => {
    turn.emit({ kind: "turnReady" });
    await finish.promise;
  });
  const done = () => vi.waitFor(() => expect(store.thread(id).working).toBe(false));
  try {
    turns.start(id);
    docs.write(task, "plan.md", "8%", 1);
    expect(store.thread(id).working).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0].prompt).toBe("check");
    finish.resolve();
    await done();
    expect(docs.pending(id)).toHaveLength(1);
    run.mockRejectedValueOnce(Error("startup failed"));
    store.begin("retry later", id);
    turns.start(id);
    await done();
    expect(docs.pending(id)).toHaveLength(1);
    run.mockImplementation(async (turn) => {
      turn.emit({ kind: "turnReady" });
    });
    store.begin("/compact", id, undefined, undefined, undefined, undefined, undefined, [], [], [], {
      source: "user",
      compact: true,
    });
    turns.start(id);
    await done();
    expect(run.mock.calls.at(-1)?.[0].prompt).toBe("/compact");
    expect(docs.pending(id)).toHaveLength(1);
    for (const text of ["verify", "repeat"]) {
      store.begin(text, id);
      turns.start(id);
      await done();
      const input = run.mock.calls.at(-1)?.[0];
      for (const value of [input?.prompt, input?.restored]) {
        expect(value?.includes('"plan.md" updated from v1 to v2')).toBe(text === "verify");
      }
      expect(JSON.stringify(store.history(id))).not.toContain("plan.md");
    }
    expect(docs.pending(id)).toEqual([]);
  } finally {
    await turns.close();
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});
