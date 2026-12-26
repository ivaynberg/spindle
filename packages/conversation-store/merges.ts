import type { DatabaseSync } from "node:sqlite";
import type { TaskPull } from "@spindle/conversation";

export function mergeStore(db: DatabaseSync) {
  const sending = new Set<string>();
  const latest = db.prepare("SELECT * FROM merge_attempts WHERE node=? ORDER BY id DESC LIMIT 1");
  function get(node: string) {
    const r = latest.get(node);
    return (
      r && {
        id: Number(r.id),
        head: String(r.head),
        target: String(r.target),
        started: Number(r.started),
        outcome: String(r.outcome),
        blocked: ["Unverified", "Queued", "Merged"].includes(String(r.outcome)),
      }
    );
  }
  function observable(node: string) {
    return sending.has(node) ? undefined : get(node)?.id;
  }
  return {
    get,
    observable,
    sent(node: string) {
      sending.delete(node);
    },
    begin(task: string, p: TaskPull, revision: number) {
      const id = Number(
        db
          .prepare(
            "INSERT INTO merge_attempts(node,task,head,target,revision,started,outcome) VALUES(?,?,?,?,?,?,'Unverified')",
          )
          .run(p.node, task, p.head, p.target, revision, Date.now()).lastInsertRowid,
      );
      sending.add(p.node);
      return id;
    },
    pending() {
      return db
        .prepare("SELECT node FROM merge_attempts WHERE outcome IN ('Unverified','Queued')")
        .all()
        .map((r) => String(r.node));
    },
    observe(p: TaskPull, id?: number) {
      if (!id || observable(p.node) !== id) return;
      const last = get(p.node);
      if (!last || !["Queued", "Unverified"].includes(last.outcome)) return;
      const matches = p.head === last.head && p.target === last.target;
      const outcome = !matches ? "Changed" : p.state === "Open" ? "Not merged" : p.state;
      db.prepare("UPDATE merge_attempts SET outcome=? WHERE id=?").run(outcome, last.id);
    },
  };
}
