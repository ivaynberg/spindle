import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import {
  type Activity,
  type Agent,
  activity,
  agent as agentSchema,
  type ClaudeMode,
  claudeMode,
  type ResolvedReference,
} from "@spindle/session-events";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { archiveStore } from "./archive";
import { assignments } from "./assignments";
import { assignBadge } from "./badges";
import { coordinationStore } from "./coordination";
import { decisionStore } from "./decisions";
import { deletionStore } from "./deletion";
import { deliveryStore } from "./delivery";
import { documentStore } from "./documents";
import { environmentStore } from "./environment";
import { executionStore, type Request } from "./execution";
import { experimentalStore } from "./experimental";
import { idleStore } from "./idle";
import { mergeStore } from "./merges";
import { trustStore } from "./organizations";
import { pinStore } from "./pins";
import { pullStore, waitingTasks } from "./pulls";
import { questionStore } from "./questions";
import { resultRetention } from "./retention";
import { historySearch } from "./search";

type Preparation = {
  remaining: string[];
  failed: boolean;
  github?: string[];
  failure?: "access" | "download";
};
export function openStore(path: string, legacy = "") {
  const lock = new DatabaseSync(path === ":memory:" ? path : `${path}.lock`);
  try {
    lock.exec("BEGIN EXCLUSIVE");
  } catch {
    lock.close();
    throw Error("Another Spindle server owns this database");
  }
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS __drizzle_migrations(id INTEGER PRIMARY KEY,hash TEXT NOT NULL,created_at INTEGER)`);
  transaction(() => {
    const migrations = readMigrationFiles({
      migrationsFolder: join(import.meta.dirname, "migrations"),
    });
    for (const migration of migrations) {
      const applied = db
        .prepare("SELECT hash FROM __drizzle_migrations WHERE created_at=?")
        .get(migration.folderMillis);
      if (applied) {
        if (applied.hash !== migration.hash) throw Error("Applied migration changed");
        continue;
      }
      for (const sql of migration.sql) db.exec(sql);
      // N2 allowed explicitly duplicated names. Keep the oldest and reserve
      // existing suffixes before numbering later duplicates in creation order.
      if (migration.folderMillis === 1798000000007) {
        const seen = new Set<string>();
        for (const row of db.prepare("SELECT id,title FROM tasks ORDER BY rowid").all()) {
          const key = String(row.title).trim().toLowerCase();
          if (seen.has(key))
            db.prepare("UPDATE tasks SET title=? WHERE id=?").run(
              availableTaskTitle(String(row.id), String(row.title)),
              row.id,
            );
          seen.add(key);
        }
      }
      db.prepare("INSERT INTO __drizzle_migrations(hash,created_at) VALUES(?,?)").run(
        migration.hash,
        migration.folderMillis,
      );
    }
    // Also recover tasks whose naming request was interrupted by shutdown.
    for (const row of db.prepare("SELECT id FROM tasks WHERE badge IS NULL ORDER BY id").all())
      assignBadge(db, String(row.id));
  });
  const execution = executionStore(db);
  const questions = questionStore(
    db,
    { transaction, insert, enqueue: (id) => execution.enqueue(id, { source: "sibling" }, true) },
    () => execution.limits().minutes,
  );
  function repos(id: string) {
    return db
      .prepare("SELECT repo,branch,base,restore FROM checkouts WHERE thread=? ORDER BY repo")
      .all(id)
      .map((r) => ({
        repo: String(r.repo),
        branch: String(r.branch),
        base: String(r.base),
        restore: r.restore ? String(r.restore) : undefined,
      }));
  }
  function register(id: string, repo: string, branch: string, base: string) {
    db.prepare("INSERT INTO checkouts(thread,repo,branch,base) VALUES(?,?,?,?)").run(
      id,
      repo,
      branch,
      base,
    );
  }
  function taskAgent(sibling: string) {
    const first = db
      .prepare(
        "SELECT agent FROM threads JOIN sessions ON sessions.thread=threads.id WHERE task=(SELECT task FROM threads WHERE id=?) ORDER BY threads.rowid LIMIT 1",
      )
      .get(sibling);
    return agentSchema.parse(first?.agent);
  }
  const threadSelect = `SELECT (SELECT json_extract(body,'$.atMs') FROM events WHERE thread=threads.id AND json_extract(body,'$.atMs') IS NOT NULL ORDER BY position DESC LIMIT 1) AS activityAt,threads.id,question_alert,(SELECT coalesce(peer.title,tasks.title) FROM questions JOIN threads peer ON peer.id=questions.target WHERE asker=threads.id AND questions.state='open') AS waiting_on,wake,settled,task,tasks.completed_at,tasks.archived,tasks.badge,tasks.title AS taskTitle,coalesce(threads.title,tasks.title) AS title,working,working_since,agent,model,claude_mode,preparation,stop_pid,state,ticket,approval,turn_id,provider_id FROM threads JOIN tasks ON tasks.id=threads.task JOIN sessions ON threads.id=sessions.thread LEFT JOIN executions ON executions.thread=threads.id`;
  function threadRow(row: Record<string, SQLOutputValue>) {
    return {
      id: String(row.id),
      wake: Number(row.wake),
      activityAt: Number(row.activityAt),
      completedAt: row.completed_at === null ? undefined : Number(row.completed_at),
      archived: Boolean(row.archived) || undefined,
      settled: Boolean(row.settled),
      task: String(row.task),
      taskTitle: String(row.taskTitle),
      taskBadge: row.badge ? String(row.badge) : undefined,
      repos: repos(String(row.id)),
      title: String(row.title),
      agent: agentSchema.parse(row.agent),
      model: String(row.model),
      mode: row.agent === "claude" ? claudeMode.parse(row.claude_mode) : undefined,
      working: Boolean(row.working),
      workingSince: row.working_since === null ? undefined : Number(row.working_since),
      waitingOn: row.waiting_on ? String(row.waiting_on) : undefined,
      questionAlert: row.question_alert ? String(row.question_alert) : undefined,
      execution: row.state
        ? {
            state: String(row.state),
            stopping: row.stop_pid != null,
            ticket: Number(row.ticket),
            canCheck: row.agent === "codex" && Boolean(row.turn_id && row.provider_id),
            approval: row.approval === null ? undefined : String(row.approval),
          }
        : undefined,
      preparation: row.preparation
        ? (JSON.parse(String(row.preparation)) as Preparation)
        : undefined,
    };
  }
  function thread(id: string) {
    const row = db.prepare(`${threadSelect} WHERE threads.id=?`).get(id);
    if (!row) throw Error("Unknown thread");
    return threadRow(row);
  }
  const decisions = decisionStore(db);
  const deletion = deletionStore(db, transaction);
  const archive = archiveStore(db, transaction, availableTaskTitle);
  function updateCompletion(fn: () => void) {
    transaction(() => {
      fn();
      archive.reconcile();
    });
  }
  const delivery = deliveryStore(db, updateCompletion);
  transaction(() => archive.reconcile());
  function list() {
    const waiting = waitingTasks(db);
    const { days } = archive.settings();
    const threads = db.prepare(`${threadSelect} ORDER BY threads.rowid DESC`).all().map(threadRow);
    const statuses = delivery.statuses();
    const active = new Set(threads.filter((t) => !t.settled).map((t) => t.task));
    return threads.map((t) => ({
      ...t,
      archiveAt:
        !t.archived && days && t.completedAt !== undefined
          ? t.completedAt + days * 86400000
          : undefined,
      planStatus: statuses.get(t.task)?.status,
      planVersion: statuses.get(t.task)?.version,
      taskComplete: !active.has(t.task) && !waiting.has(t.task) ? true : undefined,
      delivery: active.has(t.task) ? undefined : waiting.get(t.task),
    }));
  }
  function taskThreads(task: string) {
    return db
      .prepare(`${threadSelect} WHERE threads.task=? ORDER BY threads.rowid DESC`)
      .all(task)
      .map(threadRow);
  }
  function history(id: string, after = 0) {
    return db
      .prepare("SELECT position,body FROM events WHERE thread=? AND position>? ORDER BY position")
      .all(id, after)
      .map((row) => ({
        position: Number(row.position),
        activity: activity.parse(JSON.parse(String(row.body))),
      }));
  }
  function latestPrompt(id: string) {
    const row = db
      .prepare(
        "SELECT position,body FROM events WHERE thread=? AND json_extract(body,'$.kind')='user' ORDER BY position DESC LIMIT 1",
      )
      .get(id);
    if (!row) throw Error("Missing prompt");
    const prompt = activity.parse(JSON.parse(String(row.body)));
    if (prompt.kind !== "user") throw Error("Missing prompt");
    return { position: Number(row.position), prompt };
  }
  function siblingDetails(id: string, target: string) {
    const sibling = taskThreads(thread(id).task).find((t) => t.id === target && t.id !== id);
    if (!sibling) throw Error("Thread unavailable in this task or turn.");
    const { position, prompt } = latestPrompt(target);
    const entries = history(target, position);
    const reply = entries.map(({ activity: a }) => (a.kind === "delta" ? a.text : "")).join("");
    return {
      title: sibling.title,
      status: sibling.working
        ? "working"
        : entries.some((e) => e.activity.kind === "failure")
          ? "failed"
          : "finished",
      request: prompt.text.slice(0, 2000),
      reply: reply.slice(-6000),
    };
  }
  function transaction<T>(fn: () => T) {
    if (db.isTransaction) return fn();
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      db.exec("COMMIT");
      return value;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function insert(id: string, event: Activity) {
    db.prepare(
      "INSERT INTO events SELECT ?,coalesce(max(position),0)+1,? FROM events WHERE thread=?",
    ).run(id, JSON.stringify(activity.parse({ ...event, atMs: Date.now() })), id);
  }
  function begin(
    text: string,
    existing?: string,
    agent: Agent = "fixture",
    model = agent === "fixture" ? "local" : "",
    sibling?: string,
    taskName?: string,
    draft?: string,
    repositories: string[] = [],
    github: string[] = [],
    files: { id: string; name: string; data: Uint8Array }[] = [],
    request?: Request & {
      mode?: ClaudeMode;
      decision?: { id: string; answer: string };
      assignment?: string;
      compact?: boolean;
      references?: ResolvedReference[];
    },
  ) {
    return transaction(() => {
      const id = existing ?? randomUUID();
      if (existing) {
        if (db.prepare("SELECT settled FROM threads WHERE id=?").get(id)?.settled)
          throw Error("Reopen the thread first");
        if (request?.decision) decisions.resolve(id, request.decision);
        const queued = queue(id);
        if (queued.held && (!queued.paused || request?.source === "sibling"))
          throw Error("Review the paused queue first.");
        if (request?.source !== "sibling") {
          db.prepare("UPDATE sessions SET question_alert=NULL WHERE thread=?").run(id);
          db.prepare("UPDATE threads SET wake=NULL WHERE id=?").run(id);
        }
      }
      if (!existing) {
        const parent = sibling
          ? db.prepare("SELECT task FROM threads WHERE id=?").get(sibling)
          : undefined;
        if (sibling && !parent) throw Error("Unknown sibling");
        const task = parent ? String(parent.task) : randomUUID();
        if (parent) {
          if (db.prepare("SELECT archived FROM tasks WHERE id=?").get(task)?.archived)
            throw Error("Reopen the archived thread first");
          db.prepare("UPDATE tasks SET completed_at=NULL WHERE id=?").run(task);
        }
        const name = taskName?.trim();
        const words = Array.from(text.trim().replace(/\s+/gu, " "));
        const excerpt =
          words.length > 56 ? `${words.slice(0, 55).join("").trimEnd()}…` : words.join("");
        if (!parent) {
          const title = availableTaskTitle(task, name || excerpt);
          if (name && name !== title) throw Error("Task name already in use");
          db.prepare("INSERT INTO tasks(id,title,title_source,sibling_policy) VALUES(?,?,?,?)").run(
            task,
            title,
            name ? null : id,
            execution.limits().policy,
          );
          if (name) assignBadge(db, task);
        }
        db.prepare("INSERT INTO threads(id,task,title,auto_title,draft) VALUES(?,?,?,1,?)").run(
          id,
          task,
          excerpt,
          draft ?? null,
        );
        db.prepare(
          "INSERT INTO sessions(thread,agent,model,working,claude_mode) VALUES(?,?,?,0,?)",
        ).run(id, agent, model, agent === "claude" ? (request?.mode ?? "auto") : null);
      }
      if (
        !db
          .prepare(
            "UPDATE sessions SET working=1,turn_id=NULL,dispatched=0 WHERE thread=? AND working=0",
          )
          .run(id).changes
      )
        throw Error("Thread unavailable");
      execution.enqueue(id, request);
      if (repositories.length)
        savePreparation(id, {
          remaining: [...new Set(repositories)],
          failed: false,
          ...(github.length ? { github } : {}),
        });
      const references = request?.references;
      const attachments = files.map((file) => {
        db.prepare("INSERT INTO attachments(thread,id,data) VALUES(?,?,?)").run(
          id,
          file.id,
          file.data,
        );
        return { id: file.id, name: file.name, size: file.data.length };
      });
      insert(id, {
        kind: "user",
        text,
        ...(request?.assignment ? { assignment: request.assignment } : {}),
        ...(request?.compact ? { compact: true as const } : {}),
        ...(references?.length ? { references } : {}),
        ...(attachments.length ? { attachments } : {}),
      });
      return id;
    });
  }
  function savePreparation(id: string, state: Preparation) {
    db.prepare("UPDATE sessions SET preparation=? WHERE thread=?").run(JSON.stringify(state), id);
  }
  function preparation(id: string): Preparation | undefined {
    const saved = db
      .prepare("SELECT preparation FROM sessions WHERE thread=?")
      .get(id)?.preparation;
    return saved ? JSON.parse(String(saved)) : undefined;
  }
  function advance(
    id: string,
    repo: string,
    action: "ready" | "failed" | "retry" | "remove",
    failure?: Preparation["failure"],
  ) {
    transaction(() => {
      const state = preparation(id);
      if (
        !state ||
        state.remaining[0] !== repo ||
        state.failed !== (action === "retry" || action === "remove")
      )
        throw Error("Checkout state changed. Refresh and try again.");
      if (action === "remove")
        db.prepare("DELETE FROM checkouts WHERE thread=? AND repo=?").run(id, repo);
      if (action === "ready" || action === "remove") state.remaining.shift();
      state.failed = action === "failed";
      state.failure = failure;
      savePreparation(id, state);
    });
  }
  function queue(id: string) {
    const row = db
      .prepare(`SELECT queue_revision,followups,working,queue_paused,
      (SELECT position FROM events WHERE thread=? AND json_extract(body,'$.kind')='user'
       ORDER BY position DESC LIMIT 1) AS owner FROM sessions WHERE thread=?`)
      .get(id, id);
    if (!row) throw Error("Unknown thread");
    const paused = Boolean(row.queue_paused);
    const held = (!row.working || paused) && row.followups !== "[]";
    return {
      held,
      paused,
      owner: row.working || held ? Number(row.owner) : 0,
      revision: Number(row.queue_revision),
      items: JSON.parse(String(row.followups)) as {
        id: string;
        text: string;
        added?: number;
        steering?: boolean;
      }[],
    };
  }
  function queuePrompt(items: ReturnType<typeof queue>["items"]) {
    return items.map((item) => item.text).join("\n\n");
  }
  function replaceQueue(id: string, next: ReturnType<typeof queue>) {
    return transaction(() => {
      const current = queue(id);
      if (
        !current.owner ||
        current.owner !== next.owner ||
        current.revision !== next.revision ||
        (!current.held && current.items.some((item) => item.steering)) ||
        preparation(id)
      )
        throw Error("Turn or queue changed. Check the latest messages.");
      const uncertain = current.items.find((item) => item.steering);
      const prior = new Map(
        current.items.map((item, i) => [item.id, item.added ?? i - current.items.length]),
      );
      const items = next.items.map(({ id, text }) => ({
        id,
        text: text.trim(),
        added: prior.get(id) ?? current.revision + 1,
        ...(id === uncertain?.id ? { steering: true } : {}),
      }));
      if (
        items.some((item) => !item.text) ||
        new Set(items.map((item) => item.id)).size !== items.length
      )
        throw Error("Invalid queued messages");
      if (queuePrompt(items).length > 32000)
        throw Error("The next turn exceeds 32,000 characters. Shorten a message.");
      saveQueue(id, items);
      return queue(id);
    });
  }
  function saveQueue(id: string, items: ReturnType<typeof queue>["items"]) {
    db.prepare(
      "UPDATE sessions SET queue_paused=CASE WHEN ?=0 THEN 0 ELSE queue_paused END,followups=?,queue_revision=queue_revision+1 WHERE thread=?",
    ).run(items.length, JSON.stringify(items), id);
  }
  // Persist the reservation before writing to the provider. Unknown outcomes must never auto-send.
  function reserveSteer(id: string, owner: number, revision: number, key: string) {
    return transaction(() => {
      const state = queue(id);
      const item = state.items.find((row) => row.id === key);
      if (
        !item ||
        !owner ||
        state.owner !== owner ||
        state.held ||
        state.revision !== revision ||
        state.items.some((row) => row.steering)
      )
        throw Error("Turn or queue changed. Check the latest messages.");
      item.steering = true;
      saveQueue(id, state.items);
      return item.text;
    });
  }
  function settleSteer(id: string, owner: number, revision: number, accepted: boolean) {
    transaction(() => {
      const state = queue(id);
      const item = state.items.find((row) => row.steering);
      if (!item || state.owner !== owner || state.held || state.revision !== revision + 1)
        throw Error("Steer outcome needs review.");
      if (accepted) {
        insert(id, { kind: "steer", text: item.text });
        state.items.splice(state.items.indexOf(item), 1);
      } else delete item.steering;
      saveQueue(id, state.items);
    });
  }
  function promote(id: string, items: ReturnType<typeof queue>["items"]) {
    execution.enqueue(id, undefined, true);
    insert(id, { kind: "user", text: queuePrompt(items) });
    db.prepare(
      "UPDATE sessions SET working=1,queue_paused=0,followups='[]',queue_revision=queue_revision+1,turn_id=NULL,dispatched=0 WHERE thread=?",
    ).run(id);
    db.prepare("UPDATE threads SET wake=NULL WHERE id=?").run(id);
  }
  function resumeQueue(id: string, revision: number) {
    transaction(() => {
      const current = queue(id);
      if (thread(id).working || !current.held || current.revision !== revision)
        throw Error("Queue changed. Check the latest messages.");
      db.prepare("UPDATE sessions SET question_alert=NULL WHERE thread=?").run(id);
      promote(id, current.items);
    });
  }
  const messages = {
    send(sender: string, recipient: string, text: string) {
      return transaction(() => {
        const source = thread(sender);
        if (
          sender === recipient ||
          !db.prepare("SELECT 1 FROM threads WHERE task=? AND id=?").get(source.task, recipient)
        )
          throw Error("Recipient unavailable in this task. Run spindle thread list.");
        if (!text?.trim() || text.length > 1000) throw Error("Send 1 to 1000 characters of text.");
        const messageId = randomUUID();
        insert(recipient, {
          kind: "sibling",
          messageId,
          sender,
          senderTitle: source.title,
          recipient,
          text,
          atMs: Date.now(),
        });
        return { messageId, recipient };
      });
    },
    inbox(id: string) {
      // A fork includes the historical transcript, but never inherits deliveries.
      return db
        .prepare(`SELECT body FROM events WHERE thread=? AND json_extract(body,'$.kind')='sibling'
        AND json_extract(body,'$.recipient')=? ORDER BY position`)
        .all(id, id)
        .map((row) => activity.parse(JSON.parse(String(row.body))));
    },
  };
  function append(id: string, event: Activity) {
    if (event.kind === "sibling") throw Error("Use the authenticated message sender.");
    return transaction(() => record(id, event));
  }
  function record(id: string, event: Activity) {
    insert(id, event);
    if (event.kind !== "done" && event.kind !== "failure") return false;
    execution.release(id);
    if (event.kind === "done") {
      const result = questions.finish(id);
      if (result !== "none") return result === "queued";
    } else
      db.prepare(
        "UPDATE questions SET state='expired' WHERE asker=? AND state IN ('open','answered')",
      ).run(id);
    if (db.prepare("SELECT question_alert FROM sessions WHERE thread=?").get(id)?.question_alert) {
      db.prepare(
        "UPDATE sessions SET working=0,queue_revision=queue_revision+1 WHERE thread=?",
      ).run(id);
      return false;
    }
    // An interrupted provider may have performed a side effect. Require explicit recovery.
    const { items, paused } = queue(id);
    if (
      event.kind === "failure" ||
      paused ||
      !items.length ||
      items.some((item) => item.steering)
    ) {
      db.prepare(
        "UPDATE sessions SET working=0,queue_revision=queue_revision+1 WHERE thread=?",
      ).run(id);
      return event.kind === "done" && delegation.resume(id);
    }
    // Commit the terminal event and the next prompt together, even across restart.
    promote(id, items);
    return true;
  }
  function session(id: string) {
    const row = db.prepare("SELECT * FROM sessions WHERE thread=?").get(id);
    if (!row) throw Error("Unknown thread");
    return {
      agent: agentSchema.parse(row.agent),
      model: String(row.model),
      mode: row.agent === "claude" ? claudeMode.parse(row.claude_mode) : undefined,
      providerId: row.provider_id ? String(row.provider_id) : undefined,
      dispatched: Boolean(row.dispatched),
      turnId: row.turn_id ? String(row.turn_id) : undefined,
    };
  }
  function identify(id: string, provider: string, model: string, turn?: string, alias?: string) {
    const current = session(id);
    const resolving = !current.providerId && current.model === alias;
    if (current.model && current.model !== model && !resolving) throw Error("Model changed");
    db.prepare("UPDATE sessions SET provider_id=?,model=?,turn_id=? WHERE thread=?").run(
      provider,
      model,
      turn ?? null,
      id,
    );
  }
  function dispatch(id: string) {
    if (
      !db
        .prepare("UPDATE sessions SET dispatched=1 WHERE thread=? AND working=1 AND dispatched=0")
        .run(id).changes
    )
      throw Error("Turn already dispatched");
  }
  function fork(id: string, source: string, title: string, copyRepos: boolean) {
    transaction(() => {
      db.prepare("INSERT INTO threads(id,task,title) SELECT ?,task,? FROM threads WHERE id=?").run(
        id,
        title,
        source,
      );
      db.prepare(
        "INSERT INTO sessions(thread,agent,model,working,claude_mode) SELECT ?,agent,model,0,claude_mode FROM sessions WHERE thread=?",
      ).run(id, source);
      db.prepare(
        "INSERT INTO events SELECT ?,position,json_remove(body,'$.attachments','$.references','$.used','$.limit') FROM events WHERE thread=?",
      ).run(id, source);
      if (copyRepos)
        db.prepare(
          "INSERT INTO checkouts SELECT ?,repo,branch,base,restore FROM checkouts WHERE thread=?",
        ).run(id, source);
    });
  }
  function mark(
    id: string,
    settled: boolean,
    points: { repo: string; sha: string }[] = [],
    replacement?: string,
  ) {
    transaction(() => {
      if (!settled) archive.restore(thread(id).task, replacement);
      for (const point of points)
        db.prepare("UPDATE checkouts SET restore=? WHERE thread=? AND repo=?").run(
          point.sha,
          id,
          point.repo,
        );
      db.prepare("UPDATE threads SET settled=?,wake=NULL WHERE id=?").run(Number(settled), id);
      archive.reconcile();
    });
  }
  // All title writers hold the immediate transaction. Exclude only the owner.
  function availableTaskTitle(task: string, proposed: string) {
    const taken = new Set<string>();
    for (const row of db
      .prepare("SELECT title FROM tasks WHERE archived=0 AND id<>?")
      .iterate(task)) {
      taken.add(String(row.title).trim().toLowerCase());
    }
    const base = proposed.trim();
    let candidate = base;
    for (let suffix = 2; taken.has(candidate.toLowerCase()); suffix++) {
      candidate = `${base} (${suffix})`;
    }
    return candidate;
  }
  function rename(id: string, title: string, task: boolean) {
    if (task)
      transaction(() => {
        const owner = String(db.prepare("SELECT task FROM threads WHERE id=?").get(id)?.task);
        if (availableTaskTitle(owner, title) !== title.trim())
          throw Error("Task name already in use");
        db.prepare(
          "UPDATE tasks SET title_source=NULL,title=? WHERE id=(SELECT task FROM threads WHERE id=?)",
        ).run(title.trim(), id);
        assignBadge(db, owner);
      });
    else db.prepare("UPDATE threads SET auto_title=0,title=? WHERE id=?").run(title, id);
  }
  function snooze(id: string, wake: number) {
    db.prepare("UPDATE threads SET wake=? WHERE id=?").run(wake, id);
  }
  const delegation = assignments(db, {
    transaction,
    thread,
    launch(planner, prompt, brief, parent, title) {
      const { agent, model } = thread(planner);
      return begin(prompt, undefined, agent, model, parent, title, undefined, [], [], [], {
        source: "sibling",
        assignment: brief,
      });
    },
    resume(id, text) {
      begin(text, id, undefined, undefined, undefined, undefined, undefined, [], [], [], {
        source: "sibling",
        assignment: text.slice(text.indexOf(": ") + 2),
      });
    },
  });
  return {
    questions: {
      ask: questions.ask,
      reply: questions.reply,
      expire: questions.expire,
      deliver: questions.deliver,
      targets: questions.targets,
    },
    assignments: delegation,
    cancellation: {
      request(id: string, ticket: number, pid: number) {
        return Boolean(
          db
            .prepare(
              "UPDATE executions SET stop_pid=? WHERE thread=? AND ticket=? AND state='running' AND stop_pid IS NULL",
            )
            .run(pid, id, ticket).changes,
        );
      },
      pending() {
        return db
          .prepare("SELECT thread,ticket,stop_pid FROM executions WHERE stop_pid IS NOT NULL")
          .all()
          .map((row) => ({
            id: String(row.thread),
            ticket: Number(row.ticket),
            pid: Number(row.stop_pid),
          }));
      },
      finish(id: string, ticket: number, uncertain: boolean) {
        transaction(() => {
          if (
            !db
              .prepare(
                "SELECT 1 FROM executions WHERE thread=? AND ticket=? AND stop_pid IS NOT NULL",
              )
              .get(id, ticket)
          )
            return;
          db.prepare(
            "UPDATE sessions SET queue_paused=(followups!='[]'),turn_id=NULL,dispatched=0 WHERE thread=?",
          ).run(id);
          record(id, {
            kind: "failure",
            stopped: true,
            text: uncertain
              ? "Stopped by you · Tool outcome unknown. Check the workspace before retrying."
              : "Stopped by you",
          });
        });
      },
    },
    coordination: coordinationStore(db, transaction),
    decisions,
    experimental: experimentalStore(db),
    idle: idleStore(db, execution, transaction, insert),
    isIdleTurn: (id: string) => !!latestPrompt(id).prompt.idle,
    scheduling: {
      reserveReview: execution.reserveReview,
      limits: execution.limits,
      update: execution.update,
      approve: execution.approve,
      claim: (ready: ReadonlySet<string>, onStale?: (id: string) => void) =>
        transaction(() =>
          execution.claim(ready, (id) => {
            const text = "The plan changed before launch. Ask the planner for a fresh assignment.";
            db.prepare(
              "UPDATE assignments SET phase='Plan changed',report=?,unread=1,revision=revision+1 WHERE worker=?",
            ).run(text, id);
            record(id, { kind: "failure", text });
            onStale?.(id);
          }),
        ),
      pause: execution.pause,
      interrupt: execution.interrupt,
      resolve(id: string, ticket: number, result: "check" | "complete" | "retry") {
        transaction(() => {
          execution.recheck(id, ticket);
          if (result === "check") {
            // A later review must reject decisions from an earlier browser tab.
            execution.release(id);
            execution.enqueue(id);
            db.prepare("UPDATE executions SET state='interrupted' WHERE thread=?").run(id);
            return;
          }
          const { prompt, position } = latestPrompt(id);
          if (result === "complete") {
            if (
              prompt.compact &&
              !history(id, position).some((e) => e.activity.kind === "compacted")
            )
              insert(id, { kind: "compacted", manual: true });
            record(id, { kind: "done", summary: "Completion verified by user" });
            return;
          }
          insert(id, {
            kind: "failure",
            text: "Interrupted. You verified that no changes took effect.",
          });
          insert(id, prompt);
          execution.release(id);
          execution.enqueue(id);
          db.prepare(
            "UPDATE sessions SET dispatched=0,turn_id=NULL,provider_id=CASE WHEN ? THEN provider_id ELSE NULL END WHERE thread=?",
          ).run(Number(Boolean(prompt.compact)), id);
        });
      },
    },
    siblingDetails,
    readSibling(id: string, target: string) {
      const caller = thread(id);
      const { prompt } = latestPrompt(id);
      if (!caller.working || !prompt.references?.some((r) => r.thread === target))
        throw Error("Thread unavailable in this task or turn.");
      return siblingDetails(id, target);
    },
    delivery,
    merges: mergeStore(db),
    archive,
    pins: pinStore(db, transaction),
    pulls: pullStore(db, updateCompletion, delivery.sync),
    documents: documentStore(db, transaction),
    ...environmentStore(db),
    ...trustStore(db, transaction, legacy),
    finishPreparation(id: string, missing?: string) {
      if (preparation(id)?.remaining.length !== 0) throw Error("Preparation incomplete");
      if (missing) savePreparation(id, { remaining: [missing], failed: true });
      else db.prepare("UPDATE sessions SET preparation=NULL WHERE thread=?").run(id);
    },
    advance,
    preparation,
    submitted(draft?: string) {
      if (!draft) return;
      const row = db.prepare("SELECT id FROM threads WHERE draft=?").get(draft);
      if (row) return String(row.id);
    },
    applyTitle(id: string, title?: string) {
      transaction(() => {
        if (title)
          db.prepare("UPDATE threads SET title=?,auto_title=0 WHERE id=? AND auto_title=1").run(
            title,
            id,
          );
        const owner = db.prepare("SELECT id FROM tasks WHERE title_source=?").get(id);
        if (title && owner)
          db.prepare("UPDATE tasks SET title=?,title_source=NULL WHERE title_source=?").run(
            availableTaskTitle(String(owner.id), title),
            id,
          );
        if (owner) assignBadge(db, String(owner.id));
      });
    },
    attachment(thread: string, id: string) {
      return db.prepare("SELECT data FROM attachments WHERE thread=? AND id=?").get(thread, id)
        ?.data as Uint8Array | undefined;
    },
    deletion,
    purgeTask: deletion.purge,
    fork,
    mark,
    rename,
    snooze,
    register,
    dispatch,
    session,
    taskAgent,
    identify,
    setMode(id: string, mode: ClaudeMode) {
      if (
        !db
          .prepare("UPDATE sessions SET claude_mode=? WHERE thread=? AND agent='claude'")
          .run(mode, id).changes
      )
        throw Error("Claude thread required");
    },
    list,
    thread,
    taskThreads,
    retention: resultRetention(db, transaction),
    historySearch: historySearch(db, history, transaction),
    history,
    messages,
    begin,
    queue,
    reserveSteer,
    settleSteer,
    replaceQueue,
    resumeQueue,
    append,
    close: () => {
      db.close();
      lock.close();
    },
  };
}
