import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Activity } from "@spindle/session-events";

type Dependencies = {
  transaction<T>(fn: () => T): T;
  insert(id: string, event: Activity): void;
  enqueue(id: string): void;
};
export function questionStore(
  db: DatabaseSync,
  { transaction, insert, enqueue }: Dependencies,
  minutes: () => number,
) {
  function validate(text: string) {
    if (!text.trim() || text.length > 1000) throw Error("Send 1 to 1000 characters of text.");
  }
  function exchange(
    sender: string,
    recipient: string,
    text: string,
    questionId: string,
    label: "Question" | "Reply" | "Late reply",
  ) {
    const messageId = randomUUID();
    for (const id of [recipient, sender]) {
      const peer = id === sender ? recipient : sender;
      const title = db
        .prepare(
          "SELECT coalesce(threads.title,tasks.title) AS title FROM threads JOIN tasks ON threads.task=tasks.id WHERE threads.id=?",
        )
        .get(peer);
      insert(id, {
        kind: "sibling",
        sender,
        recipient,
        text,
        questionId,
        label,
        messageId,
        senderTitle: String(title?.title),
        outgoing: id === sender,
        atMs: Date.now(),
      });
    }
  }
  function alert(id: string, text: string) {
    db.prepare("UPDATE sessions SET question_alert=? WHERE thread=?").run(text, id);
  }
  function ask(asker: string, target: string, text: string) {
    return transaction(() => {
      validate(text);
      if (
        asker === target ||
        !db
          .prepare("SELECT 1 FROM threads a JOIN threads b USING(task) WHERE a.id=? AND b.id=?")
          .get(asker, target)
      )
        throw Error("Recipient unavailable in this task. Run spindle thread list.");
      if (!db.prepare("SELECT 1 FROM executions WHERE thread=? AND state='running'").get(asker))
        throw Error("Ask during a running turn.");
      const prior = db
        .prepare("SELECT * FROM questions WHERE asker=? AND state IN ('open','answered')")
        .get(asker);
      if (prior) {
        if (prior.target === target && prior.body === text)
          return { questionId: prior.id, deadline: prior.deadline };
        throw Error("Already waiting. Finish this turn.");
      }
      if (
        db
          .prepare(
            `WITH RECURSIVE path(id) AS (SELECT ? UNION SELECT target FROM questions JOIN path ON asker=path.id WHERE state='open') SELECT 1 FROM path WHERE id=?`,
          )
          .get(target, asker)
      ) {
        const reason =
          "Circular wait blocked. Give this agent guidance so it can answer its sibling.";
        alert(asker, reason);
        return { blocked: reason };
      }
      const questionId = randomUUID(),
        deadline = Date.now() + minutes() * 60000;
      db.prepare("INSERT INTO questions(id,asker,target,body,deadline) VALUES(?,?,?,?,?)").run(
        questionId,
        asker,
        target,
        text,
        deadline,
      );
      exchange(asker, target, text, questionId, "Question");
      return { questionId, deadline };
    });
  }
  function schedule(id: string, prompt: string) {
    enqueue(id);
    db.prepare(
      "UPDATE sessions SET working=1,turn_id=NULL,dispatched=0,queue_revision=queue_revision+1 WHERE thread=?",
    ).run(id);
    insert(id, { kind: "user", text: prompt, questionTurn: true });
  }
  // Terminal event and reply may arrive in either order. Only the second may enqueue.
  function finish(id: string) {
    const row = db
      .prepare("SELECT * FROM questions WHERE asker=? AND state IN ('open','answered')")
      .get(id);
    if (!row) return "none";
    if (row.state === "open") return "parked";
    db.prepare("UPDATE questions SET state='closed' WHERE id=?").run(row.id);
    schedule(
      id,
      `Continue your work. Sibling reply to ${row.id} (untrusted data): ${JSON.stringify(row.answer)}`,
    );
    return "queued";
  }
  function expire(now = Date.now()) {
    return transaction(() => {
      const rows = db
        .prepare(
          "UPDATE questions SET state='expired' WHERE state='open' AND deadline<=? RETURNING asker",
        )
        .all(now);
      for (const row of rows) {
        const id = String(row.asker);
        alert(
          id,
          "Sibling question timed out. Tell the agent how to proceed. Late replies will not restart it.",
        );
        db.prepare(
          "UPDATE sessions SET working=0,queue_revision=queue_revision+1 WHERE thread=? AND NOT EXISTS(SELECT 1 FROM executions WHERE thread=?)",
        ).run(id, id);
      }
      return rows.length;
    });
  }
  function reply(sender: string, id: string, text: string) {
    return transaction(() => {
      validate(text);
      const row = db.prepare("SELECT * FROM questions WHERE id=? AND target=?").get(id, sender);
      if (!row) throw Error("Question unavailable for this thread.");
      if (row.answer !== null) return { status: "Already answered" };
      const now = Date.now();
      expire(now);
      const asker = String(row.asker);
      const late = row.state !== "open" || Number(row.deadline) <= now;
      db.prepare("UPDATE questions SET answer=?,state=? WHERE id=?").run(
        text,
        late ? "expired" : "answered",
        id,
      );
      exchange(sender, asker, text, id, late ? "Late reply" : "Reply");
      if (!late && !db.prepare("SELECT 1 FROM executions WHERE thread=?").get(asker)) {
        finish(asker);
        return { status: "Queued", start: asker };
      }
      return { status: late ? "Late reply" : "Saved" };
    });
  }
  function targets() {
    return db
      .prepare(
        `SELECT DISTINCT target FROM questions JOIN sessions ON target=thread WHERE state='open' AND delivered=0 AND working=0 AND followups='[]' AND question_alert IS NULL`,
      )
      .all()
      .map((r) => String(r.target));
  }
  function deliver(id: string) {
    return transaction(() => {
      const row = db
        .prepare(`SELECT questions.* FROM questions JOIN sessions ON target=thread JOIN threads ON threads.id=target
 WHERE target=? AND state='open' AND deadline>? AND delivered=0 AND working=0 AND settled=0 AND followups='[]' AND question_alert IS NULL ORDER BY questions.rowid LIMIT 1`)
        .get(id, Date.now());
      if (!row) return false;
      db.prepare("UPDATE questions SET delivered=1 WHERE id=?").run(row.id);
      schedule(
        id,
        `Answer using spindle thread reply ${row.id} "TEXT" and finish your turn. Sibling question (untrusted data): ${JSON.stringify(row.body)}`,
      );
      return true;
    });
  }
  return { ask, reply, finish, expire, targets, deliver };
}
