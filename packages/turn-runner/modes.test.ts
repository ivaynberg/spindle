import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";
import { expect, test, vi } from "vitest";
import { runner } from "./index";

const agent = vi.hoisted(() => ({
  pid: 42,
  changeMode: vi.fn(),
  run: vi.fn(),
  cancel: vi.fn(),
  close: vi.fn(),
}));
vi.mock("@spindle/agent-claude", () => ({ claude: () => agent }));

test("only one switch can run and failed persistence cancels the live process", async () => {
  const home = mkdtempSync(join(tmpdir(), "mode-"));
  const store = openStore(":memory:");
  const turns = runner(store, home, () => {});
  const id = store.begin("Inspect", undefined, "claude");
  const turn = Promise.withResolvers<void>();
  const switchMode = Promise.withResolvers<boolean>();
  agent.run.mockReturnValue(turn.promise);
  agent.changeMode.mockReturnValue(switchMode.promise);
  try {
    turns.start(id);
    expect(store.thread(id).mode).toBe("auto");
    await expect(turns.changeMode(id, "manual", "plan")).rejects.toThrow("changed");
    const request = turns.changeMode(id, "acceptEdits", "auto");
    await expect(turns.changeMode(id, "plan", "auto")).rejects.toThrow("changed");
    expect(agent.changeMode).toHaveBeenCalledTimes(1);
    vi.spyOn(store, "setMode").mockImplementationOnce(() => {
      throw Error("DB write failed");
    });
    switchMode.resolve(true);
    await expect(request).rejects.toThrow("DB write failed");
    expect(agent.cancel).toHaveBeenCalledOnce();
    expect(store.session(id).mode).toBe("auto");
  } finally {
    await turns.close();
    turn.resolve();
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});
