import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";
import { expect, test } from "vitest";
import { serve } from "./index";

test("staged IDs cannot cross threads, survive removal or be consumed twice", async () => {
  const ready = Promise.withResolvers<string>();
  const home = mkdtempSync("/tmp/4k-api-");
  const db = join(home, "db");
  const store = openStore(db);
  const thread = store.begin("First");
  const other = store.begin("Other");
  for (const t of [thread, other]) store.append(t, { kind: "done", summary: "Ready" });
  store.close();
  const stop = serve(db, process.cwd(), 15484, ready.resolve);
  try {
    const { origin, hash } = new URL(await ready.promise);
    const { bearer } = await (
      await fetch(`${origin}/login`, {
        method: "POST",
        headers: { Origin: origin, Authorization: `Bearer ${hash.slice(1)}` },
      })
    ).json();
    const Authorization = `Bearer ${bearer}`;
    async function send(id?: string, attachments?: string[]) {
      const response = await fetch(`${origin}/api/send`, {
        method: "POST",
        headers: { Authorization, "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Check total", id, attachments }),
      });
      return response.json();
    }
    const base = `${origin}/api/uploads/${thread}`;
    function upload(name: string) {
      return fetch(`${base}?name=${encodeURIComponent(name)}`, {
        method: "POST",
        body: "12",
        headers: { Authorization, "Content-Type": "application/octet-stream" },
      });
    }
    expect((await upload("../bad")).status).toBe(400);
    const { id } = await (await upload("total.txt")).json();
    expect((await send(undefined, [id])).error.message).toMatch(/Attachment expired/);
    expect((await send(other, [id])).error.message).toMatch(/Attachment expired/);
    expect(existsSync(join(home, "turns", other))).toBe(false);
    const { id: removed } = await (await upload("old.txt")).json();
    await fetch(`${base}/${removed}`, { method: "DELETE", headers: { Authorization } });
    expect((await send(thread, [removed])).error.message).toMatch(/Attachment expired/);
    expect((await send(thread, [id])).result.data).toBe(thread);
    expect(
      (await fetch(`${origin}/api/attachments/${thread}/${id}`, { headers: { Authorization } }))
        .status,
    ).toBe(200);
    expect((await send(thread, [id])).error.message).toMatch(/Attachment expired/);
  } finally {
    stop();
    rmSync(home, { recursive: true, force: true });
  }
});
