import type { DatabaseSync } from "node:sqlite";
import type { TaskPull } from "@spindle/conversation";
import { type Decision, decide, evaluate, observe, type Plan } from "@spindle/delivery";

export function deliveryStore(db: DatabaseSync, updateCompletion: (fn: () => void) => void) {
  const read = db.prepare("SELECT snapshot FROM delivery_plans WHERE task=?");
  function get(task: string): Plan | undefined {
    const row = read.get(task);
    return row && JSON.parse(String(row.snapshot));
  }
  let enqueue = (task: string) => {
    void task;
  };
  let ready: ((task: string) => void) | undefined;
  function save(task: string, p: Plan) {
    db.prepare(
      "INSERT INTO delivery_plans VALUES(?,?) ON CONFLICT(task) DO UPDATE SET snapshot=excluded.snapshot",
    ).run(task, JSON.stringify(p));
    if (p.status === "checking") enqueue(task);
    if (p.status === "ready" && p.automatic && p.approved === p.revision) ready?.(task);
  }
  function sync(task: string, items: TaskPull[]) {
    const old = get(task);
    const next = observe(items, old);
    if (next && next !== old) save(task, next);
  }
  return {
    onAutomatic(schedule: (task: string) => void) {
      ready = schedule;
    },
    approveRecovery(task: string, p: Plan) {
      if (get(task)?.version !== p.version)
        throw Error("Delivery changed. Check dependencies again.");
      if (p.automatic) {
        delete p.approved;
        p.version++;
      } else decide(p, { task, version: p.version, action: "approve" });
      updateCompletion(() => save(task, p));
    },
    get,
    sync,
    listen(schedule: (task: string) => void, list: (task: string) => TaskPull[]) {
      enqueue = schedule;
      for (const row of db
        .prepare(
          "SELECT task FROM task_pulls GROUP BY task HAVING count(*)>=2 OR max(json_extract(snapshot,'$.state')='Closed')",
        )
        .all()) {
        const task = String(row.task);
        sync(task, list(task));
        if (get(task)?.status === "checking") schedule(task);
      }
    },
    statuses() {
      return new Map(
        db
          .prepare(
            "SELECT task,json_extract(snapshot,'$.status') AS status,json_extract(snapshot,'$.version') AS version FROM delivery_plans",
          )
          .all()
          .map((row) => [
            String(row.task),
            { status: String(row.status), version: Number(row.version) },
          ]),
      );
    },
    result(task: string, version: number, value: unknown) {
      const p = get(task);
      if (!p || p.version !== version || p.status !== "checking") return false;
      evaluate(p, value);
      save(task, p);
      return true;
    },
    act(d: Decision) {
      const p = get(d.task);
      if (!p) throw Error("No delivery plan");
      decide(p, d);
      save(d.task, p);
    },
  };
}
