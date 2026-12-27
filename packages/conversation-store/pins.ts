import type { DatabaseSync } from "node:sqlite";

type Target = { kind: "thread" | "task"; id: string };
type Edit = Target & ({ action: "pin" | "unpin" } | { action: "up" | "down"; neighbor: Target });

export function pinStore(db: DatabaseSync, transaction: <T>(fn: () => T) => T) {
  function visible() {
    return db
      .prepare(`SELECT p.position,p.task,p.thread FROM pins p
 LEFT JOIN threads t ON t.id=p.thread
 JOIN tasks ON tasks.id=coalesce(p.task,t.task)
 WHERE tasks.archived=0 ORDER BY p.position`)
      .all();
  }
  function list(): Target[] {
    return visible().map((row) => ({
      kind: row.task === null ? "thread" : "task",
      id: String(row.task ?? row.thread),
    }));
  }
  function edit(input: Edit) {
    return transaction(() => {
      const { kind, id, action } = input;
      if (action === "pin") {
        const target =
          kind === "task"
            ? "SELECT id FROM tasks WHERE id=? AND archived=0"
            : "SELECT threads.id FROM threads JOIN tasks ON tasks.id=threads.task WHERE threads.id=? AND tasks.archived=0";
        if (!db.prepare(target).get(id)) throw Error("Target unavailable");
        db.prepare("INSERT INTO pins(task,thread) VALUES(?,?) ON CONFLICT DO NOTHING").run(
          kind === "task" ? id : null,
          kind === "thread" ? id : null,
        );
      } else if (action === "unpin") {
        db.prepare("DELETE FROM pins WHERE task=? OR thread=?").run(
          kind === "task" ? id : null,
          kind === "thread" ? id : null,
        );
      } else if ("neighbor" in input) {
        const rows = visible(),
          index = rows.findIndex((row) => row[kind] === id);
        const a = rows[index],
          b = rows[index + (action === "up" ? -1 : 1)];
        if (!a || b?.[input.neighbor.kind] !== input.neighbor.id)
          throw Error("Pin order changed. Choose the move again.");
        // Exchange visible positions without disturbing hidden archived shortcuts.
        const set = db.prepare("UPDATE pins SET position=? WHERE position=?");
        set.run(0, a.position);
        set.run(a.position, b.position);
        set.run(b.position, 0);
      }
      return list();
    });
  }
  return { list, edit };
}
