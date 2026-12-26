import { randomUUID } from "node:crypto";
import type { openStore } from "@spindle/conversation-store";
import express, { type Express } from "express";

type Upload = { id: string; scope: string; name: string; data: Buffer; expires: NodeJS.Timeout };

// Mounted after bearer authentication. Unsent bytes never enter a workspace.
export function uploads(app: Express, store: ReturnType<typeof openStore>) {
  const pending = new Map<string, Upload>();
  function discard(id: string) {
    const file = pending.get(id);
    if (file) clearTimeout(file.expires);
    pending.delete(id);
  }
  app.post(
    "/api/uploads/:scope",
    express.raw({ type: "application/octet-stream", limit: "8mb", inflate: false }),
    (req, res) => {
      const { scope } = req.params;
      const name = req.query.name;
      if (
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 255 ||
        /[\\/\p{Cc}\p{Cf}]/u.test(name) ||
        !Buffer.isBuffer(req.body) ||
        !req.body.length
      )
        return res.sendStatus(400);
      if (scope !== "new" && !store.list().some((t) => t.id === scope && !t.settled))
        return res.sendStatus(404);
      if (
        pending.size >= 128 ||
        Array.from(pending.values()).reduce((n, f) => n + f.data.length, req.body.length) >
          64 * 1024 ** 2
      )
        return res.sendStatus(503);
      const id = randomUUID();
      pending.set(id, {
        id,
        scope,
        name,
        data: req.body,
        expires: setTimeout(() => discard(id), 30 * 60_000).unref(),
      });
      res.json({ id });
    },
  );
  app.delete("/api/uploads/:scope/:id", (req, res) => {
    if (pending.get(req.params.id)?.scope === req.params.scope) discard(req.params.id);
    res.sendStatus(204);
  });
  app.get("/api/attachments/:thread/:id", (req, res) => {
    const data = store.attachment(req.params.thread, req.params.id);
    if (!data) return res.sendStatus(404);
    res
      .set("X-Content-Type-Options", "nosniff")
      .type("application/octet-stream")
      .send(Buffer.from(data));
  });
  return {
    resolve(scope: string, ids: string[]) {
      return ids.map((id) => {
        const f = pending.get(id);
        if (!f || f.scope !== scope)
          throw Error("Attachment expired or unavailable. Retry the upload.");
        return f;
      });
    },
    discard,
    close() {
      for (const id of pending.keys()) discard(id);
    },
  };
}
