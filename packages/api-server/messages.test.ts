import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { openStore } from "@spindle/conversation-store";
import { bridge } from "@spindle/workspace-bridge";
import { expect, test, vi } from "vitest";

test("authenticated sibling inbox survives restart without changing either turn", async () => {
  const home = mkdtempSync("/tmp/sp4g-");
  const db = join(home, "db");
  const store = openStore(db);
  const notify = vi.fn();
  const work = bridge(home, store, notify);
  const api = store.begin("Update API");
  const form = store.begin("Checkout form", undefined, "fixture", "local", api);
  const other = store.begin("Billing");
  const cli = async (id: string, ...args: string[]) =>
    JSON.parse(
      (
        await promisify(execFile)(join(work.workspace(id), ".spindle/spindle"), [
          "thread",
          ...args,
          "--json",
        ])
      ).stdout,
    );
  const text = "Use orderId 🌿";
  try {
    for (const id of [api, form, other]) await work.start(id);
    const cursor = store.history(form).length;
    await expect(cli(api, "search", "Billing")).rejects.toThrow();
    await expect(cli(api, "historySearch", "Billing")).rejects.toThrow();
    for (const recipient of [api, other, "missing"])
      await expect(cli(api, "message", recipient, text)).rejects.toThrow(
        "unavailable in this task",
      );
    await expect(cli(api, "message", form, " ")).rejects.toThrow("1000");
    await expect(cli(api, "message", form, text, other)).rejects.toThrow("Use spindle");
    expect(notify).not.toHaveBeenCalled();
    const { messageId } = await cli(api, "message", form, text);
    expect(notify).toHaveBeenCalledTimes(1);
    for (const id of [api, form]) expect(store.thread(id).working).toBe(true);
    const inbox = await cli(form, "inbox");
    expect(inbox).toEqual([
      expect.objectContaining({
        messageId,
        sender: api,
        senderTitle: store.thread(api).title,
        recipient: form,
        text,
      }),
    ]);
    expect(store.history(form, cursor)).toEqual([{ position: cursor + 1, activity: inbox[0] }]);
    expect(store.history(form, cursor + 1)).toEqual([]);
    expect(await cli(other, "inbox")).toEqual([]);
    await expect(cli(other, "inbox", form)).rejects.toThrow("Use spindle");
    await cli(form, "message", api, "--help");
    await cli(form, "message", api, "--json");
    expect(await cli(api, "inbox")).toMatchObject([{ text: "--help" }, { text: "--json" }]);
    store.append(form, { kind: "done", summary: "OK" });
    store.fork("fork", form, "Fork", false);
    expect(store.messages.inbox("fork")).toEqual([]);
  } finally {
    work.close();
    store.close();
  }
  const reopened = openStore(db);
  try {
    expect(reopened.messages.inbox(form)).toMatchObject([{ sender: api, text }]);
    reopened.purgeTask(reopened.thread(form).task);
    expect(reopened.messages.inbox(form)).toEqual([]);
  } finally {
    reopened.close();
    rmSync(home, { recursive: true, force: true });
  }
});
