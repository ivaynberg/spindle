import type { DatabaseSync } from "node:sqlite";
import { type Policy, policies } from "@spindle/assignments";
import { type Agent, agent } from "@spindle/session-events";

export type Request = { source: "user" | "sibling"; approval?: string };
const agingMs = 5 * 60_000;
export function executionStore(db: DatabaseSync) {
  // openStore owns the exclusive server lock before reclaiming abandoned leases.
  function interrupt() {
    db.exec("UPDATE executions SET state='interrupted' WHERE state='running' AND stop_pid IS NULL");
  }
  interrupt();
  function limits() {
    const row = db.prepare("SELECT * FROM provider_limits").get();
    return {
      policy: row?.sibling_policy as Policy,
      minutes: Number(row?.question_minutes),
      revision: Number(row?.revision),
      codex: Number(row?.codex),
      claude: Number(row?.claude),
      fixture: Number(row?.fixture),
    };
  }
  function update(input: ReturnType<typeof limits>) {
    const { codex, claude, fixture, revision, policy, minutes } = input;
    if (!policies.includes(policy)) throw Error("Invalid sibling policy.");
    if (![codex, claude, fixture, minutes].every((n) => Number.isSafeInteger(n) && n > 0))
      throw Error("Use positive whole numbers for slots and minutes.");
    if (
      !db
        .prepare(
          "UPDATE provider_limits SET codex=?,claude=?,fixture=?,sibling_policy=?,question_minutes=?,revision=revision+1 WHERE revision=?",
        )
        .run(codex, claude, fixture, policy, minutes, revision).changes
    )
      throw Error("Provider limits changed. Reload and try again.");
    return limits();
  }
  function enqueue(id: string, request: Request = { source: "user" }, followup = false) {
    db.prepare(
      "INSERT INTO executions(thread,queued,source,state,approval,followup) VALUES(?,?,?,?,?,?)",
    ).run(
      id,
      Date.now(),
      request.source,
      request.approval === undefined ? "pending" : "approval",
      request.approval ?? null,
      Number(followup),
    );
  }
  function release(id: string) {
    db.prepare("DELETE FROM executions WHERE thread=?").run(id);
  }
  function approve(id: string, ticket: number, approval: string) {
    if (
      !db
        .prepare(
          "UPDATE executions SET state='pending',approval=NULL WHERE thread=? AND ticket=? AND state='approval' AND approval=?",
        )
        .run(id, ticket, approval).changes
    )
      throw Error("Approval changed");
  }
  // Background reviews share the same provider capacity as implementation turns.
  const reviewing = new Set<Agent>();
  function capacity() {
    const available = limits();
    for (const row of db
      .prepare(
        "SELECT agent,count(*) AS used FROM executions JOIN sessions USING(thread) WHERE state='running' GROUP BY agent",
      )
      .all()) {
      available[agent.parse(row.agent)] -= Number(row.used);
    }
    for (const provider of reviewing) available[provider]--;
    return available;
  }
  function reserveReview(provider: Agent) {
    if (reviewing.has(provider) || capacity()[provider] < 1) return;
    reviewing.add(provider);
    return () => reviewing.delete(provider);
  }
  // Reserve positions before filtering by workspace readiness. A slow socket
  // on restart must not let newer work jump ahead of an older eligible turn.
  function claim(ready: ReadonlySet<string>, stale: (id: string) => void) {
    const available = capacity();
    const candidates = db
      .prepare(`SELECT thread,agent,followup FROM executions JOIN sessions USING(thread)
      WHERE state IN ('pending','interrupted') AND working AND preparation IS NULL
      ORDER BY (source='user' OR queued<=?) DESC,queued,ticket`)
      .all(Date.now() - agingMs);
    const result = [];
    for (const row of candidates) {
      const id = String(row.thread);
      const provider = agent.parse(row.agent);
      if (available[provider] <= 0) continue;
      // Never replay a dispatched turn. Validate only the initial assignment ticket.
      if (
        ready.has(id) &&
        db
          .prepare(`SELECT 1 FROM executions e JOIN sessions s USING(thread)
      JOIN assignment_openings a ON a.ticket=e.ticket
      LEFT JOIN task_documents d ON d.task=a.source AND d.name=a.plan
      WHERE e.thread=? AND s.dispatched=0 AND d.version IS NOT a.version`)
          .get(id)
      ) {
        stale(id);
        continue;
      }
      available[provider] -= 1;
      if (!ready.has(id)) continue;
      db.prepare("UPDATE executions SET state='running' WHERE thread=?").run(id);
      result.push({ id, followup: Boolean(row.followup) });
    }
    return result;
  }
  function pause(id: string) {
    db.prepare(
      "UPDATE executions SET state='review' WHERE thread=? AND state IN ('running','interrupted')",
    ).run(id);
  }
  function recheck(id: string, ticket: number) {
    if (
      !db
        .prepare(
          "UPDATE executions SET state='interrupted' WHERE thread=? AND ticket=? AND state='review'",
        )
        .run(id, ticket).changes
    )
      throw Error("Review changed");
  }
  return {
    capacity,
    reserveReview,
    limits,
    update,
    enqueue,
    release,
    approve,
    claim,
    interrupt,
    pause,
    recheck,
  };
}
