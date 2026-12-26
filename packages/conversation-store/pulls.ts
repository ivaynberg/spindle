import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { PollSeconds, TaskPull } from "@spindle/conversation";

import { remainingGates } from "@spindle/delivery";

type Pending = Pick<TaskPull, "repo" | "branch" | "head" | "target" | "parent"> & {
  repository: string;
};

function gatedPulls(db: DatabaseSync) {
  const rows = db
    .prepare(`WITH candidates AS (
    SELECT DISTINCT task FROM task_pulls WHERE json_extract(snapshot,'$.state')='Merged' AND
    (json_array_length(snapshot,'$.evidence.checks') IS NOT 0
      OR NOT coalesce(json_extract(snapshot,'$.checkedAt'),0)
      OR json_extract(snapshot,'$.evidence.head') IS NOT json_extract(snapshot,'$.head')
      OR json_extract(snapshot,'$.evidence.target') IS NOT json_extract(snapshot,'$.target'))
  ) SELECT t.task,t.snapshot,json_extract(d.snapshot,'$.graph') as graph,
    json_extract(d.snapshot,'$.resolutions') as resolutions
    FROM candidates c JOIN task_pulls t ON t.task=c.task
    LEFT JOIN delivery_plans d ON d.task=c.task`)
    .all();
  const gated: { task: string; pull: TaskPull; reason: string }[] = [];
  for (const [task, group] of Map.groupBy(rows, (r) => String(r.task))) {
    const { graph, resolutions } = group[0];
    const pulls = group.map((r) => JSON.parse(String(r.snapshot)) as TaskPull);
    for (const { pull, reason } of remainingGates(
      pulls,
      graph ? String(graph) : undefined,
      resolutions ? JSON.parse(String(resolutions)) : [],
    ))
      gated.push({ task, pull, reason });
  }
  return gated;
}
// Derive placement from persisted task obligations, never from local branches.
export function waitingTasks(db: DatabaseSync) {
  const rows = db
    .prepare(`WITH obligations AS (
 SELECT task,json_extract(snapshot,'$.state') AS status FROM task_pulls t WHERE NOT EXISTS (SELECT 1 FROM delivery_plans d, json_each(d.snapshot,'$.resolutions') r WHERE d.task=t.task AND json_extract(r.value,'$.node')=json_extract(t.snapshot,'$.node'))
 UNION ALL SELECT task,'Pending' FROM pending_pulls
 ) SELECT task,sum(status='Open') AS opened,sum(status='Queued') AS queued,
 sum(status='Closed') AS closed,sum(status='Pending') AS pending
 FROM obligations WHERE status!='Merged' GROUP BY task`)
    .all();
  const waiting = new Map(
    rows.map((r) => [
      String(r.task),
      {
        gates: [] as string[],
        open: Number(r.opened),
        queued: Number(r.queued),
        closed: Number(r.closed),
        pending: Number(r.pending),
      },
    ]),
  );
  for (const { task, pull, reason } of gatedPulls(db)) {
    const entry = waiting.get(task) ?? {
      open: 0,
      queued: 0,
      closed: 0,
      pending: 0,
      gates: [] as string[],
    };
    entry.gates.push(`${pull.repo} #${pull.number} · ${reason}`);
    waiting.set(task, entry);
  }
  return waiting;
}
export function pullStore(
  db: DatabaseSync,
  transaction: (fn: () => void) => void,
  sync: (task: string, items: TaskPull[]) => void,
) {
  function list(task: string): TaskPull[] {
    return db
      .prepare("SELECT snapshot FROM task_pulls WHERE task=? ORDER BY rowid DESC")
      .all(task)
      .map((row) => JSON.parse(String(row.snapshot)));
  }
  function pending(task: string): Pending[] {
    return db
      .prepare("SELECT repo,branch,head,target,parent,repository FROM pending_pulls WHERE task=?")
      .all(task)
      .map(({ repo, branch, head, target, parent, repository }) => ({
        repository: String(repository),
        repo: String(repo),
        branch: String(branch),
        head: String(head),
        target: String(target),
        parent: parent ? Number(parent) : undefined,
      }));
  }
  // Only one visible client leases a notice. An unacknowledged claim expires on restart.
  let lease:
    | { token: string; until: number; repo: string; number: number; identity: string }
    | undefined;
  function polling() {
    const row = db.prepare("SELECT * FROM pr_poll").get();
    return {
      seconds: Number(row?.seconds) as PollSeconds,
      revision: Number(row?.revision),
    };
  }
  return {
    polling,
    updatePolling({ seconds, revision }: { seconds: number; revision: number }) {
      if (
        !db
          .prepare("UPDATE pr_poll SET seconds=?,revision=revision+1 WHERE revision=?")
          .run(seconds, revision).changes
      )
        throw Error("Polling changed elsewhere. Reopen Settings.");
      return polling();
    },
    current(task: string, p: TaskPull): TaskPull | undefined {
      const row = db
        .prepare("SELECT snapshot FROM task_pulls WHERE task=? AND repo=? AND number=?")
        .get(task, p.repo, p.number);
      return row && JSON.parse(String(row.snapshot));
    },
    linked(nodes: string[]) {
      return db
        .prepare(
          "SELECT task,snapshot FROM task_pulls WHERE json_extract(snapshot,'$.node') IN (SELECT value FROM json_each(?))",
        )
        .all(JSON.stringify(nodes))
        .map((row) => ({
          task: String(row.task),
          pull: JSON.parse(String(row.snapshot)) as TaskPull,
        }));
    },
    active() {
      const active = db
        .prepare(
          "SELECT task,snapshot FROM task_pulls WHERE json_extract(snapshot,'$.state') IN ('Open','Queued')",
        )
        .all()
        .map((row) => ({
          task: String(row.task),
          pull: JSON.parse(String(row.snapshot)) as TaskPull,
        }));
      return [...active, ...gatedPulls(db)];
    },
    acknowledgeNotice(token: string) {
      if (lease?.token !== token) return;
      db.prepare("UPDATE pr_events SET unread=0 WHERE repo=? AND number=? AND identity=?").run(
        lease.repo,
        lease.number,
        lease.identity,
      );
      lease = undefined;
    },
    takeNotice() {
      if (lease && lease.until > Date.now()) return null;
      const row = db.prepare("SELECT * FROM pr_events WHERE unread=1 ORDER BY rowid LIMIT 1").get();
      if (!row) return null;
      const event = JSON.parse(String(row.body));
      lease = {
        token: randomUUID(),
        until: Date.now() + 15000,
        repo: String(row.repo),
        number: Number(row.number),
        identity: String(row.identity),
      };
      return {
        token: lease.token,
        identity: lease.identity,
        kind: event.kind === "comment" ? ("comment" as const) : ("check" as const),
        task: String(row.task),
        repo: String(row.repo),
        number: Number(row.number),
        label: event.kind === "comment" ? "Review comment left" : "Checks failed",
      };
    },
    list,
    pending,
    reserve(task: string, p: Pending) {
      transaction(() => {
        db.prepare("INSERT INTO pending_pulls VALUES(?,?,?,?,?,?,?)").run(
          task,
          p.repo,
          p.branch,
          p.head,
          p.target,
          p.parent ?? null,
          p.repository,
        );
      });
    },
    save(task: string, p: TaskPull, resolve = false) {
      transaction(() => {
        const row = db
          .prepare("SELECT snapshot FROM task_pulls WHERE task=? AND repo=? AND number=?")
          .get(task, p.repo, p.number);
        const old: TaskPull | undefined = row && JSON.parse(String(row.snapshot));
        if (old && old.node !== p.node) throw Error("Pull request identity changed.");
        const snapshot = JSON.stringify({
          ...p,
          expectedTarget: old?.expectedTarget ?? old?.target ?? p.target,
          editHead: p.signals?.some(
            (e) =>
              e.kind === "check" &&
              e.state === "failed" &&
              /^Reconcile /i.test(e.label) &&
              p.evidence?.checks.includes(e.label),
          )
            ? p.head
            : old?.editHead,
          signals: p.signals ?? (!p.evidence && old?.head === p.head ? old.signals : undefined),
          stateObservedAt: old?.state === p.state ? old.stateObservedAt : Date.now(),
          parent: old?.parent ?? p.parent,
        });
        db.prepare(
          "INSERT INTO task_pulls VALUES(?,?,?,?) ON CONFLICT(task,repo,number) DO UPDATE SET snapshot=excluded.snapshot",
        ).run(task, p.repo, p.number, snapshot);
        for (const event of p.signals ?? []) {
          const notice =
            (p.state === "Open" || p.state === "Queued") &&
            ((event.kind === "comment" && event.state === "open") ||
              (event.kind === "check" && event.state === "failed"));
          const identity = JSON.stringify([event.kind, event.id, event.state]);
          db.prepare(
            "INSERT OR IGNORE INTO pr_events VALUES(?,?,?,?,?,coalesce((SELECT unread FROM pr_events WHERE repo=? AND number=? AND identity=? LIMIT 1),?))",
          ).run(
            task,
            p.repo,
            p.number,
            identity,
            JSON.stringify(event),
            p.repo,
            p.number,
            identity,
            Number(notice),
          );
        }
        sync(task, list(task));
        if (resolve)
          db.prepare("DELETE FROM pending_pulls WHERE task=? AND repo=? AND branch=?").run(
            task,
            p.repo,
            p.branch,
          );
      });
    },
  };
}
