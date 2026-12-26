import type { DatabaseSync } from "node:sqlite";

export function deletionStore(db: DatabaseSync, transaction: <T>(fn: () => T) => T) {
  return {
    scope(task: string) {
      const counts = db
        .prepare(`SELECT
 (SELECT count(*) FROM task_documents WHERE task=?) documents,
 (SELECT count(*) FROM attachments JOIN threads ON threads.id=attachments.thread WHERE task=?) attachments,
 (SELECT count(*) FROM events JOIN threads ON threads.id=events.thread WHERE task=? AND json_extract(body,'$.kind') IN ('tool','toolEnd') AND json_type(body,'$.result')='text') results`)
        .get(task, task, task);
      return {
        documents: Number(counts?.documents),
        attachments: Number(counts?.attachments),
        results: Number(counts?.results),
      };
    },
    pending() {
      return db
        .prepare("SELECT * FROM deletion_cleanup")
        .all()
        .map((row) => ({
          task: String(row.task),
          id: String(row.thread),
          repos: JSON.parse(String(row.repositories)) as string[],
        }));
    },
    finish(id: string) {
      db.prepare("DELETE FROM deletion_cleanup WHERE thread=?").run(id);
    },
    purge(task: string) {
      transaction(() => {
        // Keep only the identifiers needed to replay local cleanup after a crash.
        db.prepare(`INSERT INTO deletion_cleanup SELECT id,task,
 (SELECT json_group_array(repo) FROM checkouts WHERE thread=threads.id)
 FROM threads WHERE task=?`).run(task);
        for (const table of ["executions", "attachments", "events", "checkouts", "sessions"])
          db.prepare(
            `DELETE FROM ${table} WHERE thread IN (SELECT id FROM threads WHERE task=?)`,
          ).run(task);
        db.prepare("DELETE FROM threads WHERE task=?").run(task);
        db.prepare("DELETE FROM tasks WHERE id=?").run(task);
      });
    },
  };
}
