import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { ConflictNotice, Overlap } from "@spindle/session-events";
import { experimentalStore } from "./experimental";

type Row = Overlap & {
  id: string;
  task: string;
  first_vote: string | null;
  second_vote: string | null;
  decision: string | null;
  resolved: number;
};
function key(m: Overlap) {
  return JSON.stringify([m.first, m.second, m.repo, m.path, m.base, m.line]);
}
function describe(row: Row): ConflictNotice {
  const {
    id,
    task,
    repo,
    path,
    base,
    line,
    first,
    second,
    first_vote: a,
    second_vote: b,
    decision,
  } = row;
  const agreed = a && a === b ? a : null;
  const state = row.resolved
    ? "resolved"
    : decision
      ? "chosen"
      : agreed
        ? "agreed"
        : a && b
          ? "disputed"
          : "waiting";
  return {
    id,
    task,
    repo,
    path,
    base,
    line,
    first,
    second,
    state,
    owner: decision ?? agreed,
    human: !!decision,
  };
}

export function coordinationStore(db: DatabaseSync, transaction: <T>(fn: () => T) => T) {
  const flags = experimentalStore(db);
  const visible = `SELECT n.* FROM conflict_notices n JOIN tasks k ON k.id=n.task
 JOIN threads a ON a.id=n.first AND a.task=n.task JOIN threads b ON b.id=n.second AND b.task=n.task
 WHERE NOT k.archived AND NOT a.settled AND NOT b.settled`;
  function current(id: string) {
    const row = db.prepare(`${visible} AND n.id=? AND NOT n.resolved`).get(id) as Row | undefined;
    if (!flags.settings().coordination || !row) throw Error("Conflict is no longer active.");
    return row;
  }
  // A single shared receipt is visible in both thread inboxes, or neither on rollback.
  function reconcile(task: string, scan: { matches: Overlap[]; incomplete: string[] }) {
    if (!flags.settings().coordination) return false;
    return transaction(() => {
      const previous = db
        .prepare("SELECT * FROM conflict_notices WHERE task=? AND resolved=0")
        .all(task) as Row[];
      const open = new Map(previous.map((row) => [key(row), row]));
      const seen = new Set<string>();
      let changed = false;
      for (const m of scan.matches) {
        const identity = key(m);
        if (seen.has(identity)) continue;
        seen.add(identity);
        if (open.has(identity)) continue;
        db.prepare(
          "INSERT INTO conflict_notices(id,task,first,second,repo,path,base,line) VALUES(?,?,?,?,?,?,?,?)",
        ).run(randomUUID(), task, m.first, m.second, m.repo, m.path, m.base, m.line);
        changed = true;
      }
      if (!scan.incomplete.length) {
        const active = db.prepare(`${visible} AND n.task=? AND NOT n.resolved`).all(task) as Row[];
        for (const row of active)
          if (!seen.has(key(row))) {
            db.prepare("UPDATE conflict_notices SET resolved=1 WHERE id=?").run(row.id);
            changed = true;
          }
      }
      return changed;
    });
  }
  function vote(thread: string, id: string, claim: boolean) {
    return transaction(() => {
      const row = current(id);
      if (thread !== row.first && thread !== row.second) throw Error("Notice unavailable.");
      const first = thread === row.first;
      const owner = first === claim ? row.first : row.second;
      if ((first ? row.first_vote : row.second_vote) === owner) return describe(row);
      if (describe(row).state !== "waiting") throw Error("Ownership proposal closed.");
      db.prepare(
        first
          ? "UPDATE conflict_notices SET first_vote=? WHERE id=?"
          : "UPDATE conflict_notices SET second_vote=? WHERE id=?",
      ).run(owner, id);
      return describe(current(id));
    });
  }
  function choose(id: string, owner: string) {
    transaction(() => {
      const row = current(id);
      if (row.decision === owner) return;
      if (describe(row).state !== "disputed" || !(owner === row.first || owner === row.second))
        throw Error("Decision unavailable.");
      db.prepare("UPDATE conflict_notices SET decision=? WHERE id=?").run(owner, id);
    });
  }
  function inbox(thread: string) {
    if (!flags.settings().coordination) return [];
    const rows = db
      .prepare(`${visible} AND (n.first=? OR n.second=?) ORDER BY n.rowid`)
      .all(thread, thread) as Row[];
    return rows.map((r) => ({
      kind: "conflict",
      ...describe(r),
      proposal: r.first === thread ? r.first_vote : r.second_vote,
    }));
  }
  function list(thread?: string) {
    const config = flags.settings();
    if (!config.coordination) return [];
    const rows = db
      .prepare(
        `${visible} AND (n.task=(SELECT task FROM threads WHERE id=?) OR (? AND (n.decision IS NOT NULL OR (NOT n.resolved AND n.first_vote<>n.second_vote)))) ORDER BY n.rowid DESC`,
      )
      .all(thread ?? null, Number(config.decisionInbox)) as Row[];
    return rows.map(describe);
  }
  return { inbox, vote, choose, list, reconcile };
}
