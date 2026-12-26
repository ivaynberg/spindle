import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openStore } from "./index";

test("invalid first message rolls back and busy threads reject another turn", () => {
  const store = openStore(":memory:");
  try {
    expect(() => store.begin(" ")).toThrow();
    expect(store.list()).toEqual([]);
    const id = store.begin("first");
    expect(() => store.begin("overlap", id)).toThrow();
    store.append(id, { kind: "done", summary: "ok" });
    store.begin("next", id);
    expect(store.history(id, 2)).toEqual([
      { position: 3, activity: { kind: "user", atMs: expect.any(Number), text: "next" } },
    ]);
  } finally {
    store.close();
  }
});
test("a thread pins its provider and resolved model across turns", () => {
  const store = openStore(":memory:");
  try {
    const id = store.begin("First", undefined, "codex");
    store.identify(id, "session", "model", "turn");
    store.append(id, { kind: "done", summary: "ok" });
    store.begin("Next", id, "claude", "wrong");
    expect(store.session(id)).toEqual({
      agent: "codex",
      providerId: "session",
      model: "model",
      turnId: undefined,
      dispatched: false,
    });
    expect(() => store.identify(id, "other", "wrong")).toThrow();
  } finally {
    store.close();
  }
});
test("dispatch survives a crash and cannot be repeated before a new prompt", () => {
  const store = openStore(":memory:");
  try {
    const id = store.begin("Live", undefined, "codex");
    store.dispatch(id);
    expect(store.session(id).dispatched).toBe(true);
    expect(() => store.dispatch(id)).toThrow("already dispatched");
    store.append(id, { kind: "failure", text: "Interrupted" });
    store.begin("Explicit retry", id);
    expect(store.session(id).dispatched).toBe(false);
  } finally {
    store.close();
  }
});
test("only one server recovers a given database", () => {
  const home = mkdtempSync(join(tmpdir(), "spindle-lock-"));
  const path = join(home, "test.sqlite");
  try {
    const store = openStore(path);
    try {
      expect(() => openStore(path)).toThrow("Another Spindle");
    } finally {
      store.close();
    }
    openStore(path).close();
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("organization trust imports once, rolls back invalid replacements and rejects stale edits", () => {
  const home = mkdtempSync(join(tmpdir(), "trust-"));
  const path = join(home, "spindle.sqlite");
  const legacy = " Example,EXAMPLE,org-two";
  const store = openStore(path, legacy);
  try {
    const before = store.trust();
    expect(before.orgs).toEqual(["example", "org-two"]);
    expect(() => store.replaceTrust(before.revision, ["first", "bad/name"])).toThrow();
    expect(() => store.replaceTrust(before.revision, ["First", "first"])).toThrow();
    expect(store.trust()).toEqual(before);
    const next = store.replaceTrust(before.revision, [" My-Team "]);
    expect(next.orgs).toEqual(["my-team"]);
    expect(() => store.replaceTrust(before.revision, [])).toThrow("changed");
    store.replaceTrust(next.revision, []);
  } finally {
    store.close();
  }
  const restarted = openStore(path, legacy);
  try {
    expect(restarted.trust().orgs).toEqual([]);
  } finally {
    restarted.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("task client is stable across sibling overrides and alias resolution is one-time", () => {
  const store = openStore(":memory:");
  try {
    const first = store.begin("First", undefined, "claude", "opus");
    store.identify(first, "session", "claude-opus-4-5", undefined, "opus");
    expect(() => store.identify(first, "session", "other", undefined, "claude-opus-4-5")).toThrow(
      "Model changed",
    );
    store.append(first, { kind: "done", summary: "ok" });
    const sibling = store.begin("Second", undefined, "fixture", undefined, first);
    expect(store.taskAgent(sibling)).toBe("claude");
  } finally {
    store.close();
  }
});

test.each(["", "    ", " Payments "])("title ownership survives reload for task %j", (name) => {
  const home = mkdtempSync(join(tmpdir(), "titles-"));
  const file = join(home, "test.db");
  let db = openStore(file);
  try {
    const id = db.begin(
      "Prevent duplicate orders",
      undefined,
      "fixture",
      undefined,
      undefined,
      name,
    );
    const sibling = db.begin("Check retries", undefined, "fixture", undefined, id);
    db.applyTitles(sibling, { thread: "Test retries", task: "Wrong parent" });
    expect(db.list()[0]?.taskTitle).toBe(name.trim() || "Prevent duplicate orders");
    db.rename(id, "Edit", false);
    db.rename(id, "Prevent duplicate orders", false);
    db.applyTitles(id, { task: "Checkout", thread: "Late title" });
    db.close();
    db = openStore(file);
    expect(db.list()).toMatchObject([
      { title: "Test retries", taskTitle: name.trim() || "Checkout" },
      { title: "Prevent duplicate orders", taskTitle: name.trim() || "Checkout" },
    ]);
    expect(db.history(id)).toHaveLength(1);
    expect(db.history(sibling)).toHaveLength(1);
  } finally {
    db.close();
    rmSync(home, { recursive: true, force: true });
  }
});
test("a task rename from another sibling blocks only the task result", () => {
  const db = openStore(":memory:");
  try {
    const id = db.begin("A first message");
    const sibling = db.begin("Another message", undefined, "fixture", undefined, id);
    db.rename(sibling, "Manual", true);
    db.applyTitles(id, { task: "Late", thread: "Generated" });
    expect(db.list()[1]).toMatchObject({ title: "Generated", taskTitle: "Manual" });
  } finally {
    db.close();
  }
});

test("generated names skip settled tasks and use the first gap without renaming threads", () => {
  const db = openStore(":memory:");
  try {
    const base = db.begin("first", undefined, "fixture", undefined, undefined, "  CAFÉ orders  ");
    db.mark(base, true);
    const other = db.begin("another");
    db.rename(other, "Café orders (3)", true);
    const pending = db.begin("third");
    const later = db.begin("fourth");
    const result = { task: "Café orders", thread: "Café orders" };
    db.applyTitles(later, result);
    db.applyTitles(pending, result);
    expect(db.list()).toMatchObject([
      { taskTitle: "Café orders (2)", title: "Café orders" },
      { taskTitle: "Café orders (4)", title: "Café orders" },
      { taskTitle: "Café orders (3)" },
      { taskTitle: "CAFÉ orders", settled: true },
    ]);
  } finally {
    db.close();
  }
});
test("supplied and edited names reject collisions, provisional titles take a suffix", () => {
  const db = openStore(":memory:");
  try {
    const name = "Checkout reliability";
    const first = db.begin(name);
    const result = { task: name, thread: "Check retries" };
    db.applyTitles(first, result);
    expect(() =>
      db.begin("second", undefined, "fixture", undefined, undefined, "  CHECKOUT reliability "),
    ).toThrow("already in use");
    const edited = db.begin("third");
    expect(() => db.rename(edited, name, true)).toThrow("already in use");
    const failed = db.begin(name);
    db.applyTitles(edited, result);
    expect(db.list().map((row) => row.taskTitle)).toEqual([`${name} (2)`, `${name} (3)`, name]);
    expect(db.history(failed)).toHaveLength(1);
  } finally {
    db.close();
  }
});

test("upgrade numbers legacy duplicates without stealing a reserved suffix or losing ownership", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const home = mkdtempSync(join(tmpdir(), "spindle-old-"));
  try {
    const file = join(home, "data");
    const store = openStore(file);
    const original = store.begin("Checkout");
    const next = store.begin("Other");
    store.begin("Checkout (2)");
    store.close();
    const old = new DatabaseSync(file);
    old.exec(
      "DROP INDEX thread_draft; ALTER TABLE threads DROP COLUMN draft; DELETE FROM __drizzle_migrations WHERE created_at=1798000000007; UPDATE tasks SET title=' CHECKOUT ' WHERE title='Other'",
    );
    old.close();
    const updated = openStore(file);
    try {
      expect(updated.list().map((t) => t.taskTitle)).toEqual([
        "Checkout (2)",
        "CHECKOUT (3)",
        "Checkout",
      ]);
      expect(updated.history(next)[0].activity).toMatchObject({ text: "Other" });
      expect(updated.history(original)[0].activity).toMatchObject({ text: "Checkout" });
    } finally {
      updated.close();
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("streaming updates preserve the last timestamp for the task picker", () => {
  const store = openStore(":memory:");
  try {
    const id = store.begin("Investigate receipts");
    store.append(id, { kind: "delta", text: "In progress" });
    expect(store.list()[0].activityAt).toBeGreaterThan(0);
  } finally {
    store.close();
  }
});

test("checkout decisions survive restart and reject duplicate or stale recovery", () => {
  const dir = mkdtempSync(join(tmpdir(), "spindle-queue-"));
  const path = join(dir, "store.sqlite");
  let store = openStore(path);
  try {
    const draft = crypto.randomUUID();
    const thread = store.begin(
      "Check cart",
      undefined,
      "fixture",
      undefined,
      undefined,
      undefined,
      draft,
      ["org/api", "org/api", "org/web", "org/types"],
    );
    store.register(thread, "org/api", "main", "abcd");
    store.advance(thread, "org/api", "ready");
    store.advance(thread, "org/web", "failed");
    store.close();
    store = openStore(path);
    expect(store.submitted(draft)).toBe(thread);
    expect(store.list()[0].preparation).toEqual({
      remaining: ["org/web", "org/types"],
      failed: true,
    });
    expect(() => store.advance(thread, "org/types", "remove")).toThrow();
    const retryAt = Date.now();
    store.advance(thread, "org/web", "retry");
    expect(store.thread(thread).workingSince).toBeGreaterThanOrEqual(retryAt);
    expect(() => store.advance(thread, "org/web", "retry")).toThrow();
    store.advance(thread, "org/web", "failed");
    store.advance(thread, "org/web", "remove");
    store.advance(thread, "org/types", "ready");
    expect(() => store.advance(thread, "org/web", "remove")).toThrow();
    store.finishPreparation(thread, "org/api");
    expect(store.preparation(thread)?.failed).toBe(true);
    store.advance(thread, "org/api", "retry");
    store.advance(thread, "org/api", "ready");
    store.finishPreparation(thread);
    expect(store.preparation(thread)).toBeUndefined();
    expect(store.history(thread)).toHaveLength(1);
    expect(store.list()).toHaveLength(1);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("delivery follows all siblings and outstanding task PRs across restart", () => {
  const home = mkdtempSync(join(tmpdir(), "delivery-"));
  const path = join(home, "spindle.sqlite");
  let store = openStore(path);
  try {
    const id = store.begin("Orders");
    store.append(id, { kind: "done", summary: "ready" });
    const { task } = store.thread(id);
    const sibling = store.begin("Test", undefined, "fixture", "local", id);
    store.append(sibling, { kind: "done", summary: "ready" });
    store.mark(id, true);
    store.snooze(sibling, Date.now() + 60000);
    const pull = {
      repo: "acme/web",
      branch: "csv",
      number: 5,
      head: "a".repeat(40),
      node: "web5",
      target: "main",
      title: "CSV export",
    };
    expect(store.list().every((t) => !t.taskComplete)).toBe(true);
    store.mark(sibling, true);
    expect(store.list().every((t) => t.taskComplete)).toBe(true);
    store.mark(sibling, false);
    expect(store.thread(id).settled).toBe(true);
    expect(store.list().every((t) => !t.taskComplete)).toBe(true);
    store.pulls.save(task, { ...pull, state: "Open" });
    expect(store.list().some((t) => t.delivery)).toBe(false);
    store.mark(sibling, true);
    store.close();
    store = openStore(path);
    expect(store.list().every((t) => t.delivery?.open === 1)).toBe(true);
    store.pulls.save(task, { ...pull, state: "Closed" });
    expect(store.list()[0].delivery?.closed).toBe(1);
    store.pulls.save(task, { ...pull, state: "Queued" });
    expect(store.list()[0].delivery?.queued).toBe(1);
    const gate = {
      ...pull,
      state: "Merged" as const,
      checkedAt: 1,
      evidence: {
        head: pull.head,
        target: pull.target,
        checks: ["Deploy API"],
        requiredReviews: 0,
        approvals: 0,
        mergeState: "UNKNOWN",
        decision: null,
      },
    };
    const verified = { ...gate, evidence: { ...gate.evidence, checks: [] } };
    store.pulls.save(task, { ...pull, state: "Merged" });
    expect(store.list()[0].delivery?.gates).toEqual([
      "acme/web #5 · Refresh to verify required checks",
    ]);
    expect(store.pulls.active()).toHaveLength(1);
    store.pulls.save(task, verified);
    expect(store.list().some((t) => t.delivery)).toBe(false);
    store.pulls.reserve(task, { ...pull, repository: "web" });
    expect(store.list()[0].delivery?.pending).toBe(1);
    store.pulls.save(task, verified, true);
    expect(store.list().some((t) => t.delivery)).toBe(false);
    store.pulls.save(task, gate);
    expect(store.list()[0].delivery?.gates).toEqual(["acme/web #5 · Deploy API · pending"]);
    store.pulls.save(task, { ...pull, state: "Merged" });
    store.close();
    store = openStore(path);
    expect(store.list()[0].taskComplete).toBeFalsy();
    expect(store.pulls.active()).toHaveLength(1);
    store.pulls.save(task, {
      ...gate,
      signals: [
        {
          kind: "check",
          state: "success",
          label: "Deploy API",
          id: "1",
          url: "",
          at: "2026-12-20",
        },
      ],
    });
    expect(store.pulls.active()).toHaveLength(0);
    expect(store.list().every((t) => t.taskComplete)).toBe(true);
    store.pulls.save(task, { ...pull, node: "web6", number: 6, parent: 5, state: "Merged" });
    expect(store.list().every((t) => !t.taskComplete && t.settled)).toBe(true);
    expect(store.pulls.active().map((p) => p.pull.node)).toEqual(["web6"]);
    store.pulls.save(task, { ...verified, node: "web6", number: 6, parent: 5 });
    expect(store.list().every((t) => t.taskComplete)).toBe(true);
    store.pulls.save(task, { ...pull, node: "web7", number: 7, parent: 5, state: "Open" });
    expect(store.list().every((t) => !t.taskComplete && t.settled && t.delivery?.open === 1)).toBe(
      true,
    );
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("working interval survives dispatch and restart, resets on review and completion", async () => {
  const dir = mkdtempSync(join(tmpdir(), "spindle-status-"));
  const path = join(dir, "db");
  let store = openStore(path);
  try {
    const id = store.begin("first");
    const start = store.thread(id).workingSince;
    expect(start).toBeGreaterThan(0);
    store.scheduling.claim(new Set([id]));
    store.close();
    store = openStore(path);
    expect(store.thread(id).workingSince).toBe(start);
    store.scheduling.pause(id);
    await new Promise((resolve) => setTimeout(resolve, 10));
    store.scheduling.resolve(id, Number(store.thread(id).execution?.ticket), "retry");
    expect(store.thread(id).workingSince).toBeGreaterThan(Number(start));
    store.append(id, { kind: "done", summary: "ok" });
    expect(store.thread(id).workingSince).toBeUndefined();
    store.begin("next", id);
    expect(store.thread(id).workingSince).toBeGreaterThan(Number(start));
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
