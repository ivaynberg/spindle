import { randomUUID } from "node:crypto";
import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import { type DecisionList, decisionQuestion, type UserDecision } from "@spindle/session-events";
import { experimentalStore } from "./experimental";

function parse(row: Record<string, SQLOutputValue>): UserDecision {
  return {
    ...decisionQuestion.parse(JSON.parse(String(row.question))),
    id: String(row.id),
    thread: String(row.thread),
    created: Number(row.created),
    answer: row.answer === null ? null : String(row.answer),
  };
}

export function decisionStore(db: DatabaseSync) {
  const flags = experimentalStore(db);
  function ask(thread: string, json: string) {
    if (!flags.settings().decisionInbox) throw Error("Decision Inbox disabled. Ask in chat.");
    if (
      !db
        .prepare("SELECT 1 FROM executions WHERE thread=? AND state='running' AND stop_pid IS NULL")
        .get(thread)
    )
      throw Error("Ask during an active turn.");
    const q = decisionQuestion.parse(JSON.parse(json));
    const body = JSON.stringify(q);
    const previous = db
      .prepare("SELECT id,question,answer FROM user_decisions WHERE thread=? AND request_key=?")
      .get(thread, q.key);
    if (previous) {
      if (previous.question !== body) throw Error("Use a new key for a different question.");
      return { id: previous.id, answered: previous.answer !== null };
    }
    const id = randomUUID();
    if (
      !db
        .prepare(
          "INSERT INTO user_decisions(id,thread,request_key,question,created) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
        )
        .run(id, thread, q.key, body, Date.now()).changes
    )
      throw Error("A decision is already pending. End this turn.");
    return { id, answered: false };
  }
  function get(id: string) {
    const row = db.prepare("SELECT * FROM user_decisions WHERE id=?").get(id);
    if (!row) throw Error("Decision unavailable.");
    return parse(row);
  }
  function resolve(thread: string, { id, answer }: { id: string; answer: string }) {
    if (
      !db
        .prepare("UPDATE user_decisions SET answer=? WHERE thread=? AND id=? AND answer IS NULL")
        .run(answer, thread, id).changes
    )
      throw Error("Decision unavailable.");
  }
  function list(thread?: string): DecisionList {
    const enabled = flags.settings().decisionInbox;
    const questions =
      enabled || thread
        ? db
            .prepare(
              `SELECT d.* FROM user_decisions d JOIN threads t ON t.id=d.thread JOIN tasks k ON k.id=t.task WHERE d.thread=? OR (? AND NOT k.archived) ORDER BY d.created`,
            )
            .all(thread ?? null, Number(enabled))
            .map(parse)
        : [];
    const requests = enabled
      ? (db
          .prepare(`SELECT r.id,r.worker thread,'Document access · '||r.name label,NULLIF(r.status,'Pending') answer FROM access_requests r JOIN threads t ON t.id=r.worker JOIN tasks k ON k.id=t.task WHERE NOT k.archived
 UNION ALL SELECT b.id,b.planner,'Review assignment plan · '||json_extract(b.proposal,'$.plan'),NULL FROM batches b JOIN threads t ON t.id=b.planner JOIN tasks k ON k.id=t.task WHERE b.status='Review' AND NOT k.archived`)
          .all() as DecisionList["requests"])
      : [];
    return { enabled, questions, requests };
  }
  return { ask, get, resolve, list };
}
