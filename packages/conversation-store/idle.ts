import type { DatabaseSync } from "node:sqlite";
import type { Activity } from "@spindle/session-events";
import type { executionStore } from "./execution";

export function idleStore(
  db: DatabaseSync,
  execution: ReturnType<typeof executionStore>,
  transaction: <T>(fn: () => T) => T,
  insert: (id: string, event: Activity) => void,
) {
  function policy() {
    const row = db.prepare("SELECT enabled,revision FROM idle_compaction").get();
    return { enabled: Boolean(row?.enabled), revision: Number(row?.revision) };
  }
  function update({ enabled, revision }: ReturnType<typeof policy>) {
    if (
      !db
        .prepare("UPDATE idle_compaction SET enabled=?,revision=revision+1 WHERE revision=?")
        .run(Number(enabled), revision).changes
    )
      throw Error("Idle policy changed. Reload and retry.");
    return policy();
  }
  // Read only the tail of each session. A new prompt or compaction invalidates older telemetry.
  const eligible = db.prepare(`SELECT s.thread, s.agent, last.position FROM sessions s
 JOIN threads t ON t.id=s.thread JOIN tasks k ON k.id=t.task
 JOIN events last ON last.thread=s.thread AND last.position=(SELECT max(position) FROM events WHERE thread=s.thread)
 JOIN events usage ON usage.thread=s.thread AND usage.position=(
 SELECT position FROM events WHERE thread=s.thread AND body->>'kind' IN ('user','usage','compacted') ORDER BY position DESC LIMIT 1)
 WHERE (? IS NULL OR s.thread=?) AND s.agent IN ('codex','claude') AND s.provider_id IS NOT NULL
 AND NOT s.working AND NOT t.settled AND NOT k.archived AND s.preparation IS NULL
 AND s.followups='[]' AND s.question_alert IS NULL AND coalesce(t.wake,0)<=?
 AND last.body->>'atMs'<=?
 AND (SELECT body->>'kind' FROM events WHERE thread=s.thread AND body->>'kind'!='sibling'
   ORDER BY position DESC LIMIT 1)='done'
 AND usage.body->>'kind'='usage' AND usage.body->>'limit'>0 AND (usage.body->>'used') >= 0.8*(usage.body->>'limit')
 AND NOT coalesce((SELECT body->>'compact' FROM events WHERE thread=s.thread AND body->>'kind'='user' ORDER BY position DESC LIMIT 1),0)
 AND NOT EXISTS(SELECT 1 FROM executions WHERE thread=s.thread)
 AND NOT EXISTS(SELECT 1 FROM executions e JOIN sessions busy USING(thread)
   WHERE busy.agent=s.agent AND e.state IN ('pending','interrupted'))
 AND NOT EXISTS(SELECT 1 FROM questions WHERE (asker=s.thread OR target=s.thread) AND state IN ('open','answered'))
 AND NOT EXISTS(SELECT 1 FROM batches WHERE planner=s.thread AND status='Review')
 AND NOT EXISTS(SELECT 1 FROM batches b JOIN assignments a ON a.batch=b.id
   WHERE b.planner=s.thread AND a.phase IN ('Assigned','In progress','Blocked'))
 AND NOT EXISTS(SELECT 1 FROM assignment_wakes WHERE thread=s.thread)
 AND NOT EXISTS(SELECT 1 FROM access_requests WHERE worker=s.thread AND status='Pending')
 ORDER BY last.body->>'atMs'`);
  function candidates(id: string | null = null) {
    if (!policy().enabled) return [];
    const capacity = execution.capacity();
    const now = Date.now();
    return eligible
      .all(id, id, now, now - 15 * 60000)
      .filter((row) => capacity[row.agent === "codex" ? "codex" : "claude"] > 0)
      .map((row) => ({ id: String(row.thread), position: Number(row.position) }));
  }
  function claim({ id, position }: ReturnType<typeof candidates>[number]) {
    return transaction(() => {
      if (candidates(id)[0]?.position !== position) return false;
      db.prepare("UPDATE sessions SET working=1,turn_id=NULL,dispatched=0 WHERE thread=?").run(id);
      execution.enqueue(id);
      db.prepare("UPDATE executions SET state='running' WHERE thread=?").run(id);
      insert(id, { kind: "user", text: "/compact", compact: true, idle: true });
      return true;
    });
  }
  return { policy, update, candidates, claim };
}
