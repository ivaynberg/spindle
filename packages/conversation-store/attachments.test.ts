import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openStore } from "./index";

test("attachments commit with the message, survive restart, stay out of forks and purge with the task", () => {
  const home = mkdtempSync("/tmp/spindle-attachments-");
  const path = join(home, "db");
  let store = openStore(path);
  try {
    const file = { id: randomUUID(), name: "tax.csv", data: new Uint8Array([0, 255]) };
    function send(files: (typeof file)[]) {
      return store.begin(
        "Check totals",
        undefined,
        "fixture",
        "local",
        undefined,
        undefined,
        undefined,
        [],
        [],
        files,
      );
    }
    expect(() => send([file, file])).toThrow();
    expect(store.list()).toHaveLength(0);
    const thread = send([file]);
    store.close();
    store = openStore(path);
    expect(store.attachment(thread, file.id)).toEqual(file.data);
    const fork = randomUUID();
    store.fork(fork, thread, "Copy", true);
    expect(store.history(fork)[0].activity).not.toHaveProperty("attachments");
    expect(store.attachment(fork, file.id)).toBeUndefined();
    store.purgeTask(store.thread(thread).task);
    expect(store.attachment(thread, file.id)).toBeUndefined();
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});
