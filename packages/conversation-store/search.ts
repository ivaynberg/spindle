import type { DatabaseSync } from "node:sqlite";
import { project } from "@spindle/conversation";
import type { Entry } from "@spindle/session-events";

// Replay only the affected suffix, beginning at a turn boundary. A delta
// can extend an earlier message, even across intervening tool activity.
function refresh(db: DatabaseSync, history: (thread: string, after: number) => Entry[]) {
  const start = db.prepare(
    "SELECT max(position) AS pos FROM events WHERE thread=? AND position<=? AND json_extract(body,'$.kind')='user'",
  );
  const remove = db.prepare("DELETE FROM search_messages WHERE thread=? AND position>?");
  const insert = db.prepare(
    "INSERT INTO search_messages(thread,position,sender,at_ms) VALUES(?,?,?,?)",
  );
  const body = db.prepare("INSERT INTO search_text(rowid,body) VALUES(?,?)");
  for (const pending of db.prepare("SELECT * FROM search_pending").all()) {
    const thread = String(pending.thread);
    const after = Number(start.get(thread, pending.first_position)?.pos ?? 1) - 1;
    remove.run(thread, after);
    const entries = history(thread, after);
    const { rows } = project(
      entries.map(({ position, activity }) => ({ position: position - after, activity })),
    );
    let turnTime = 0;
    function add(id: number, sender: string, text: string) {
      const event = entries[id - 1].activity;
      const at = ("atMs" in event && event.atMs) || turnTime;
      const { lastInsertRowid } = insert.run(thread, id + after, sender, at);
      body.run(lastInsertRowid, text);
    }
    for (const row of rows) {
      if (row.role === "user") {
        const event = entries[row.id - 1].activity;
        turnTime = event.kind === "user" ? (event.atMs ?? 0) : 0;
      }
      if (row.role === "header") {
        for (const item of row.history)
          if (item.kind === "commentary") add(item.id, "Assistant", item.text);
      } else if (row.role === "sibling")
        add(row.id, row.outgoing ? `To ${row.senderTitle}` : row.senderTitle, row.text);
      else if (row.role === "assistant") add(row.id, "Assistant", row.text);
      else if ((row.role === "user" || row.role === "steer") && !row.compact && !row.questionTurn)
        add(row.id, row.assignment ? "Assignment" : "You", row.text);
    }
  }
  db.exec("DELETE FROM search_pending");
}

export function historySearch(
  db: DatabaseSync,
  history: (thread: string, after: number) => Entry[],
  transaction: (fn: () => void) => void,
) {
  db.function("search_literal", (value, pattern) =>
    Number(new RegExp(String(pattern), "iu").test(String(value))),
  );
  return (query: string, offset = 0) => {
    transaction(() => refresh(db, history));
    // FTS5 trigrams need three code points. Short queries use the same
    // literal substring semantics without interpreting operators or wildcards.
    const indexed = Array.from(query).length >= 3;
    const literal = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu");
    const where = indexed ? "search_text MATCH ?" : "search_literal(body,?)";
    const term = indexed ? `"${query.replaceAll('"', '""')}"` : literal.source;
    return db
      .prepare(`SELECT m.thread,m.position,m.sender,m.at_ms,body,k.archived,t.settled,coalesce(t.title,k.title) title,k.badge,k.title taskTitle
 FROM search_text JOIN search_messages m ON m.id=search_text.rowid
 JOIN threads t ON t.id=m.thread JOIN tasks k ON k.id=t.task
 WHERE ${where} ORDER BY m.at_ms DESC,m.thread,m.position DESC LIMIT 51 OFFSET ?`)
      .all(term, offset)
      .map((r) => {
        const text = String(r.body);
        const index = Math.max(0, text.search(literal));
        const end = index + query.length;
        return {
          thread: String(r.thread),
          position: Number(r.position),
          sender: String(r.sender),
          atMs: Number(r.at_ms),
          archived: Boolean(r.archived) || undefined,
          settled: Boolean(r.settled),
          title: String(r.title),
          taskTitle: String(r.taskTitle),
          taskBadge: r.badge ? String(r.badge) : undefined,
          before: (index > 72 ? "…" : "") + text.slice(Math.max(0, index - 72), index),
          match: text.slice(index, end),
          after: text.slice(end, end + 88) + (end + 88 < text.length ? "…" : ""),
        };
      });
  };
}
