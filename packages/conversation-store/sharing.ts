import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Board, Decision, Permission } from "@spindle/assignments";

export function sharing(db: DatabaseSync) {
  function documents(task: string): Board["documents"] {
    return db
      .prepare("SELECT name,version,visibility FROM task_documents WHERE task=? ORDER BY name")
      .all(task) as Board["documents"];
  }
  function grant(
    source: string,
    worker: string,
    name: string,
    version: number,
    mode: Permission,
    wholeTask: boolean,
  ) {
    const recipient = db.prepare("SELECT task FROM threads WHERE id=?").get(worker)?.task;
    const doc = db
      .prepare("SELECT version,body FROM task_documents WHERE task=? AND name=?")
      .get(source, name);
    if (!recipient || source === recipient || !doc || doc.version !== version)
      throw Error("Document or destination changed. Review access again.");
    const scope = wholeTask ? "" : worker;
    db.prepare(
      "DELETE FROM document_grants WHERE source=? AND name=? AND recipient=? AND scope=?",
    ).run(source, name, recipient, scope);
    if (mode !== "Inherited")
      db.prepare("INSERT INTO document_grants VALUES(?,?,?,?,?,?,?,?)").run(
        source,
        name,
        recipient,
        scope,
        worker,
        mode,
        version,
        mode === "Snapshot" ? doc.body : null,
      );
  }
  // A thread assigned into an existing task can read its planner's shared context.
  // That edge is never an ancestor of the existing task or its descendants.
  function shared(worker: string): Board["shared"] {
    return db
      .prepare(`WITH RECURSIVE
 me AS (SELECT task FROM threads WHERE id=?),
 parents(id) AS (
 SELECT parent_task FROM tasks JOIN me ON tasks.id=me.task
 UNION SELECT t.parent_task FROM tasks t JOIN parents p ON p.id=t.id
 ), origin AS (SELECT t.task FROM assignments a JOIN batches b ON b.id=a.batch JOIN threads t ON t.id=b.planner WHERE a.worker=?),
 available AS (
 SELECT d.task source,t.title,d.name,
 CASE WHEN coalesce(g.mode,h.mode)='Snapshot' THEN coalesce(g.version,h.version) ELSE d.version END version,
 coalesce(g.mode,h.mode,CASE WHEN d.visibility='Workspace' OR
 (d.visibility='Descendants' AND (d.task IN origin OR (d.task IN parents AND NOT EXISTS (
 SELECT 1 FROM document_grants blocked WHERE blocked.source=d.task AND blocked.name=d.name
 AND blocked.scope='' AND blocked.recipient IN parents AND blocked.mode IN ('Not shared','Snapshot')
 )))) THEN 'Read-only' ELSE 'Not shared' END) access
 FROM task_documents d JOIN tasks t ON t.id=d.task CROSS JOIN me
 LEFT JOIN document_grants g ON g.source=d.task AND g.name=d.name AND g.recipient=me.task AND g.scope=?
 LEFT JOIN document_grants h ON h.source=d.task AND h.name=d.name AND h.recipient=me.task AND h.scope=''
 WHERE d.task<>me.task)
 SELECT * FROM available WHERE access<>'Not shared' ORDER BY title,name`)
      .all(worker, worker, worker) as Board["shared"];
  }
  function requests(worker: string): Board["requests"] {
    return db
      .prepare(`SELECT r.id,r.worker thread,t.title,s.title source,dest.title task,r.name,r.reason,d.version,r.status,
 CASE WHEN r.status='Pending' THEN d.body END body FROM access_requests r JOIN task_documents d ON d.task=r.source AND d.name=r.name
 JOIN tasks s ON s.id=r.source JOIN threads t ON t.id=r.worker JOIN tasks dest ON dest.id=t.task
 WHERE r.worker=? ORDER BY (r.status='Pending') DESC,r.rowid DESC`)
      .all(worker) as Board["requests"];
  }
  function grants(source: string): Board["grants"] {
    return db
      .prepare(`SELECT g.name,g.worker,CASE WHEN scope='' THEN t.title ELSE w.title END recipient,
 scope,mode FROM document_grants g JOIN tasks t ON t.id=g.recipient JOIN threads w ON w.id=g.worker WHERE source=?`)
      .all(source)
      .map((r) => ({
        name: String(r.name),
        worker: String(r.worker),
        recipient: String(r.recipient),
        wholeTask: r.scope === "",
        mode: r.mode as Permission,
      }));
  }
  function answer(worker: string, d: Extract<Decision, { op: "answer" }>) {
    const r = db
      .prepare(
        "SELECT source,name FROM access_requests WHERE id=? AND worker=? AND status='Pending'",
      )
      .get(d.request, worker);
    if (!r) throw Error("Request already resolved.");
    const denied = d.action === "deny";
    if (d.action === "live")
      db.prepare(
        "DELETE FROM document_grants WHERE source=? AND name=? AND scope=? AND mode='Not shared'",
      ).run(r.source, r.name, worker);
    if (!denied)
      grant(
        String(r.source),
        worker,
        String(r.name),
        d.version,
        d.action === "copy" ? "Snapshot" : "Read-only",
        d.action === "live",
      );
    db.prepare("UPDATE access_requests SET status=? WHERE id=?").run(
      denied ? "Denied" : d.action === "copy" ? "Snapshot shared" : "Live access",
      d.request,
    );
    return `Read access for ${r.name} ${denied ? "denied. Do not request again." : "approved. Use spindle assignment shared and read."} ${d.note ?? ""}`;
  }
  function command(worker: string, [op, source, name, arg, body]: string[]) {
    if (op === "shared") return shared(worker);
    if (!source || !name) throw Error("Specify a source task and document name.");
    const match = shared(worker).find((r) => r.source === source && r.name === name);
    if (op === "request") {
      if (match) return match;
      if (!arg?.trim() || arg.length > 1000) throw Error("Explain why this document is needed.");
      const doc = db
        .prepare(
          "SELECT 1 FROM task_documents WHERE task=? AND name=? AND task<>(SELECT task FROM threads WHERE id=?)",
        )
        .get(source, name, worker);
      if (!doc)
        throw Error(
          "Cannot request this reference. Check the source and document name with the planner before waiting.",
        );
      db.prepare(
        "INSERT OR IGNORE INTO access_requests(id,worker,source,name,reason) VALUES(?,?,?,?,?)",
      ).run(randomUUID(), worker, source, name, arg);
      return "Access requested. End this turn. Do not retry.";
    }
    if (!match) throw Error("Document not shared.");
    if (op === "write") {
      if (match.access !== "Read and write" || !body || !Number.isSafeInteger(Number(arg)))
        throw Error("Write access and expected version required.");
      if (
        !db
          .prepare(
            "UPDATE task_documents SET body=?,version=version+1,writer=? WHERE task=? AND name=? AND version=?",
          )
          .run(body, worker, source, name, Number(arg)).changes
      )
        throw Error("Version changed. Read again.");
      return { version: Number(arg) + 1 };
    }
    return match.access === "Snapshot"
      ? db
          .prepare(
            "SELECT snapshot body,version FROM document_grants WHERE source=? AND name=? AND recipient=(SELECT task FROM threads WHERE id=?) AND scope IN ('',?) ORDER BY length(scope) DESC LIMIT 1",
          )
          .get(source, name, worker, worker)
      : db
          .prepare("SELECT body,version FROM task_documents WHERE task=? AND name=?")
          .get(source, name);
  }
  return { grant, shared, requests, grants, documents, answer, command };
}
