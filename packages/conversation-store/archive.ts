import type { DatabaseSync } from "node:sqlite";
import { waitingTasks } from "./pulls";

export function archiveStore(
  db: DatabaseSync,
  transaction: <T>(fn: () => T) => T,
  available: (task: string, name: string) => string,
) {
  function settings() {
    const row = db.prepare("SELECT days,revision FROM archive_policy").get();
    return { days: row?.days == null ? null : Number(row.days), revision: Number(row?.revision) };
  }
  function restore(task: string, replacement?: string) {
    const row = db.prepare("SELECT title FROM tasks WHERE id=? AND archived=1").get(task);
    if (!row) return;
    const title = (replacement ?? String(row.title)).trim();
    if (!title || available(task, title) !== title)
      throw Error("Task name already in use. Choose a new task name before reopening.");
    db.prepare(
      "UPDATE tasks SET archived=0,completed_at=NULL,title=?,title_source=NULL WHERE id=?",
    ).run(title, task);
  }
  // Use the same obligations as the sidebar, inside the writer transaction.
  function reconcile() {
    const waiting = waitingTasks(db);
    const rows = db
      .prepare(
        "SELECT id,completed_at,archived,id IN (SELECT task FROM threads WHERE settled=0) active FROM tasks",
      )
      .all();
    for (const r of rows) {
      const id = String(r.id);
      if (r.active || waiting.has(id)) {
        if (r.archived) restore(id);
        else if (r.completed_at !== null)
          db.prepare("UPDATE tasks SET completed_at=NULL WHERE id=?").run(id);
      } else if (r.completed_at === null)
        db.prepare("UPDATE tasks SET completed_at=? WHERE id=?").run(Date.now(), id);
    }
  }
  function sweep() {
    return transaction(() => {
      reconcile();
      const { days } = settings();
      return (
        days !== null &&
        !!db
          .prepare("UPDATE tasks SET archived=1 WHERE archived=0 AND completed_at<=?")
          .run(Date.now() - days * 86400000).changes
      );
    });
  }
  return {
    restore,
    reconcile,
    settings,
    sweep,
    manual(id: string) {
      transaction(() => {
        reconcile();
        if (
          !db
            .prepare(
              "UPDATE tasks SET archived=1 WHERE id=(SELECT task FROM threads WHERE id=?) AND completed_at IS NOT NULL AND archived=0",
            )
            .run(id).changes
        )
          throw Error("Only completed tasks can be archived.");
      });
    },
    save({ days, revision }: { days: number | null; revision: number }) {
      if (days !== null && (!Number.isSafeInteger(days) || days < 1))
        throw Error("Enter a positive whole number of days.");
      if (
        !db
          .prepare("UPDATE archive_policy SET days=?,revision=revision+1 WHERE revision=?")
          .run(days, revision).changes
      )
        throw Error("Archive settings changed. Reload and try again.");
      return settings();
    },
  };
}
