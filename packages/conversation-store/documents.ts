import type { DatabaseSync } from "node:sqlite";

export function documentStore(db: DatabaseSync, transaction: (fn: () => void) => void) {
  const list = db.prepare("SELECT name,version FROM task_documents WHERE task=? ORDER BY name");
  const read = db.prepare("SELECT version,body FROM task_documents WHERE task=? AND name=?");
  const create = db.prepare(
    "INSERT INTO task_documents(task,name,body,version) VALUES(?,?,?,1) ON CONFLICT(task,name) DO NOTHING RETURNING version",
  );
  const update = db.prepare(
    "UPDATE task_documents SET body=?,writer=?,version=version+1 WHERE task=? AND name=? AND version=? RETURNING version",
  );
  const subscribe = db.prepare(`INSERT INTO document_subscriptions(thread,task,name,version)
    SELECT id,task,?,? FROM threads WHERE id=? AND task=?
    ON CONFLICT(thread,task,name) DO UPDATE SET version=max(version,excluded.version)`);
  const pending = db.prepare(`SELECT s.name,s.version AS previous,d.version
    FROM document_subscriptions s JOIN task_documents d USING(task,name)
    JOIN threads t ON t.id=s.thread AND t.task=s.task
    WHERE s.thread=? AND d.version>s.version AND d.writer IS NOT s.thread ORDER BY s.name`);
  const advance = db.prepare(`UPDATE document_subscriptions SET version=max(version,?)
    WHERE thread=? AND name=? AND task=(SELECT task FROM threads WHERE id=?)`);
  return {
    subscribe(thread: string, task: string, name: string, version: number) {
      subscribe.run(name, version, thread, task);
    },
    pending(thread: string) {
      return pending.all(thread).map((row) => ({
        name: String(row.name),
        previous: Number(row.previous),
        version: Number(row.version),
      }));
    },
    delivered(thread: string, updates: { name: string; version: number }[]) {
      transaction(() => {
        for (const { name, version } of updates) advance.run(version, thread, name, thread);
      });
    },
    list(task: string) {
      return list.all(task);
    },
    read(task: string, name: string) {
      const row = read.get(task, name);
      if (!row) throw Error("Document not found.");
      return { version: Number(row.version), body: String(row.body) };
    },
    write(task: string, name: string, body: string, expected?: number, writer?: string) {
      const row =
        expected === undefined
          ? create.get(task, name, body)
          : update.get(body, writer ?? null, task, name, expected);
      if (row) return { name, version: Number(row.version) };
      if (expected === undefined) throw Error(`${name} already exists. Read it before editing.`);
      const current = read.get(task, name);
      if (!current) throw Error("Document not found.");
      throw Error(
        `${name} changed (expected ${expected}, current ${current.version}). Read the latest version and retry.`,
      );
    },
  };
}
