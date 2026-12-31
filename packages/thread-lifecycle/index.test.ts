import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, StatementSync } from "node:sqlite";
import { openStore } from "@spindle/conversation-store";
import { bridge } from "@spindle/workspace-bridge";
import { expect, test, vi } from "vitest";
import { lifecycle } from "./index";

test("fork isolation, stale confirmation, cleanup failure, GC and explicit rebase", async () => {
  const home = mkdtempSync("/tmp/sp3-");
  const store = openStore(join(home, "db"));
  const work = bridge(home, store, () => {});
  let fail = false;
  const life = lifecycle(
    home,
    store,
    work,
    () => {},
    () => {
      if (fail) throw Error("injected");
    },
  );
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.test", ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  try {
    git(home, "init", "-b", "main", "seed");
    const seed = join(home, "seed");
    writeFileSync(join(seed, "file"), "base\n");
    git(seed, "add", ".");
    git(seed, "commit", "-m", "base");
    const base = git(seed, "rev-parse", "HEAD");
    const bare = join(home, "repositories/org/repo.git");
    git(home, "clone", "--bare", seed, bare);
    const id = store.begin("Plan");
    store.append(id, { kind: "done", summary: "ok" });
    store.identify(id, "session", "local");
    await work.start(id);
    const furnish = ["repo", "furnish", "org/repo"];
    const results = await Promise.allSettled([
      work.command(id, [...furnish, "feature"]),
      work.command(id, [...furnish, "conflict"]),
    ]);
    expect(results[0].status).toBe("fulfilled");
    expect(results[1]).toMatchObject({
      status: "rejected",
      reason: new Error("Already furnished. Use Git to switch branches in the existing checkout."),
    });
    await expect(work.command(id, furnish)).resolves.toMatchObject({
      branch: "feature",
      path: "org--repo",
    });
    expect(store.thread(id).repos).toHaveLength(1);
    const cwd = work.workspace(id);
    const repo = join(cwd, "org--repo");
    const file = join(repo, "file");
    life.review(id, "turn", true);
    writeFileSync(file, "staged\n");
    git(repo, "add", "file");
    writeFileSync(file, "dirty\n");
    writeFileSync(join(repo, "new"), "new");
    writeFileSync(join(cwd, "loose"), "draft");
    expect(life.review(id, "turn").files).toHaveLength(2);
    const preview = life.preview(id);
    expect(preview.losses).toContain("loose");
    await expect(life.action(id, "settle", preview.revision)).rejects.toThrow("confirmation");
    git(repo, "config", "core.worktree", repo);
    for (const kind of ["full", "commits", "clean"]) {
      const fork = await life.action(id, kind, "Fork");
      if (!fork) throw Error();
      expect(store.session(fork).providerId).toBeUndefined();
      expect(store.history(fork)).toEqual(store.history(id));
      const dir = join(work.workspace(fork), "org--repo");
      if (kind === "clean") {
        expect(existsSync(dir)).toBe(false);
        continue;
      }
      expect(git(dir, "rev-parse", "--show-toplevel")).toBe(
        git(home, "-C", dir, "rev-parse", "--absolute-git-dir").replace(/\/\.git$/, ""),
      );
      expect(git(dir, "show", ":file")).toBe(kind === "full" ? "staged" : "base");
      expect(existsSync(join(dir, "new"))).toBe(kind === "full");
      expect(readFileSync(join(dir, "file"), "utf8")).toBe(kind === "full" ? "dirty\n" : "base\n");
    }
    writeFileSync(file, "other");
    await expect(life.action(id, "settle", preview.revision, true)).rejects.toThrow("changed");
    const next = life.preview(id);
    fail = true;
    await expect(life.action(id, "settle", next.revision, true)).rejects.toThrow("injected");
    expect(readFileSync(file, "utf8")).toBe("other");
    fail = false;
    await life.action(id, "settle", next.revision, true);
    expect(existsSync(cwd)).toBe(false);
    writeFileSync(join(seed, "file"), "advanced");
    git(seed, "commit", "-am", "advanced");
    git(
      seed,
      "push",
      bare,
      `HEAD:refs/namespaces/${store.list().find((t) => t.id === id)?.task}/refs/heads/feature`,
    );
    git(bare, "gc", "--prune=now");
    const ref = `refs/namespaces/${store.thread(id).task}/refs/heads/feature`;
    const tip = git(bare, "rev-parse", ref);
    for (const t of store.taskThreads(store.thread(id).task))
      if (t.id !== id) store.mark(t.id, true);
    await life.action(id, "archive");
    expect(git(bare, "rev-parse", ref)).toBe(tip);
    await life.action(id, "reopen");
    expect(git(repo, "rev-parse", "HEAD")).toBe(base);
    expect(git(repo, "status", "--porcelain")).toBe("");
    expect(life.newer(id)).toEqual(["org/repo"]);
    expect(life.preview(id).losses).toEqual([]);
    for (const flag of ["assume-unchanged", "skip-worktree"]) {
      git(repo, "update-index", `--${flag}`, "file");
      writeFileSync(file, "invisible");
      const masked = life.preview(id);
      expect(masked.losses.join()).toContain("hidden index entry");
      await expect(life.action(id, "settle", masked.revision)).rejects.toThrow("confirmation");
      expect(await life.action(id, "rebase")).toBe("agent");
      expect(readFileSync(file, "utf8")).toBe("invisible");
      git(repo, "update-index", `--no-${flag}`, "file");
      git(repo, "restore", "file");
    }
    git(repo, "notes", "add", "-m", "private");
    expect(life.preview(id).losses.join()).toContain("refs/notes/commits");
    git(repo, "update-ref", "-d", "refs/notes/commits");
    await life.action(id, "rebase");
    expect(readFileSync(file, "utf8")).toBe("advanced");
  } finally {
    work.close();
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
}, 30000);

test("task deletion removes sibling workspaces and SQLite records only for the confirmed group", async () => {
  const home = mkdtempSync("/tmp/sp-delete-");
  const path = join(home, "db");
  const store = openStore(path);
  const work = bridge(home, store, () => {});
  const life = lifecycle(home, store, work, () => {});
  try {
    const id = store.begin("Failed");
    const task = store.list()[0].task;
    store.append(id, { kind: "failure", text: "failed" });
    store.register(id, "org/repo", "test", "base");
    const sibling = store.begin("Sibling", undefined, "fixture", undefined, id);
    const keep = store.begin("Keep");
    const retained = work.workspace(keep);
    await work.start(id);
    const cwd = work.workspace(id);
    const other = work.workspace(sibling);
    writeFileSync(join(cwd, "dirty"), "lost");
    await expect(life.deleteTask(task, [id])).rejects.toThrow("changed");
    await expect(life.deleteTask(task, [id, sibling])).rejects.toThrow("finish");
    expect(existsSync(join(cwd, "dirty"))).toBe(true);
    store.append(sibling, { kind: "done", summary: "done" });
    store.mark(sibling, true);
    await life.deleteTask(task, [id, sibling]);
    expect(existsSync(cwd)).toBe(false);
    expect(existsSync(other)).toBe(false);
    expect(existsSync(retained)).toBe(true);
    expect(store.list().map((t) => t.id)).toEqual([keep]);
    const db = new DatabaseSync(path);
    try {
      for (const table of ["events", "sessions", "checkouts"])
        expect(db.prepare(`SELECT * FROM ${table} WHERE thread IN (?,?)`).all(id, sibling)).toEqual(
          [],
        );
      expect(db.prepare("SELECT * FROM tasks WHERE id=?").get(task)).toBeUndefined();
      expect(db.prepare("SELECT * FROM threads WHERE task=?").get(task)).toBeUndefined();
    } finally {
      db.close();
    }
  } finally {
    work.close();
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("status and lifecycle read just the requested thread and checkouts at either scale", async () => {
  const home = mkdtempSync("/tmp/sp4a-");
  const path = join(home, "db");
  const store = openStore(path);
  const work = bridge(home, store, () => {});
  const life = lifecycle(home, store, work, () => {});
  try {
    const id = store.begin("Fix tax rounding");
    const sibling = store.begin("Audit invoices", undefined, "fixture", "local", id);
    store.register(id, "atlas/web", "fix/tax", "abc");
    store.register(sibling, "atlas/billing", "audit", "def");
    const expected = store.list().find((t) => t.id === id);
    const get = vi.spyOn(StatementSync.prototype, "get");
    const all = vi.spyOn(StatementSync.prototype, "all");
    async function check() {
      get.mockClear();
      all.mockClear();
      await expect(work.command(id, ["repo", "status"])).resolves.toEqual(expected?.repos);
      expect(get.mock.calls).toEqual([[id]]);
      expect(all.mock.calls).toEqual([[id]]);
      expect(all.mock.results[0].value).toHaveLength(1);
      get.mockClear();
      all.mockClear();
      expect(life.available(id)).toEqual(expected);
      expect(get.mock.calls).toEqual([[id]]);
      expect(all.mock.calls).toEqual([[id]]);
    }
    await check();
    const seed = new DatabaseSync(path);
    try {
      seed.exec(`BEGIN;
        WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<10000)
        INSERT INTO tasks(id,title) SELECT 'other-'||n,'Other '||n FROM seq;
        INSERT INTO threads(id,task) SELECT id,id FROM tasks WHERE id LIKE 'other-%';
        INSERT INTO sessions(thread,agent,model,working) SELECT id,'fixture','local',0 FROM threads WHERE id LIKE 'other-%';
        INSERT INTO checkouts(thread,repo,branch,base) SELECT id,'other/app','main','xyz' FROM threads WHERE id LIKE 'other-%';
        COMMIT;`);
    } finally {
      seed.close();
    }
    await check();
    await expect(work.command(id, ["thread", "list"])).resolves.toEqual([
      { id: sibling, title: "Audit invoices" },
      { id, title: "Fix tax rounding" },
    ]);
    await expect(work.command(id, ["task", "repos"])).resolves.toEqual([
      "atlas/billing",
      "atlas/web",
    ]);
    await expect(work.command("missing", ["repo", "status"])).rejects.toThrow("Unknown thread");
    expect(() => life.available("missing")).toThrow("Unknown thread");
  } finally {
    vi.restoreAllMocks();
    work.close();
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("assignment approval cannot join a destination reserved for deletion", async () => {
  const home = mkdtempSync("/tmp/sp4f-lock-");
  const s = openStore(join(home, "db"));
  const work = bridge(home, s, () => {});
  const stop = Promise.withResolvers<void>();
  const life = lifecycle(home, s, work, () => stop.promise);
  try {
    const planner = s.begin("Plan"),
      dest = s.begin("Existing");
    s.append(dest, { kind: "done", summary: "OK" });
    const { task, taskTitle } = s.thread(dest);
    s.documents.write(s.thread(planner).task, "Plan", "work");
    s.assignments.command(planner, [
      "propose",
      JSON.stringify({
        plan: "Plan",
        version: 1,
        key: "k",
        jobs: [{ title: "Work", brief: "Do it" }],
      }),
    ]);
    const batch = s.assignments.board(planner).batches[0].id;
    const deleting = life.deleteTask(task, [dest]);
    expect(() =>
      s.assignments.decide(
        planner,
        {
          op: "approve",
          batch,
          always: false,
          notify: "all",
          routes: [{ destination: { kind: "existing", task, title: taskTitle }, grants: [] }],
        },
        life.assertIdle,
      ),
    ).toThrow("busy");
    expect(s.taskThreads(task)).toHaveLength(1);
    stop.resolve();
    await deleting;
    expect(s.list()).toHaveLength(1);
  } finally {
    stop.resolve();
    work.close();
    s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("interrupted deletion replays only owned refs and preserves another task through GC", async () => {
  const home = mkdtempSync("/tmp/sp7h-");
  const path = join(home, "db");
  let store = openStore(path);
  let work = bridge(home, store, () => {});
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.test", ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  try {
    const life = lifecycle(home, store, work, () => {});
    git(home, "init", "-b", "main", "seed");
    const seed = join(home, "seed");
    writeFileSync(join(seed, "invoice.csv"), "saved");
    git(seed, "add", ".");
    git(seed, "commit", "-m", "base");
    const sha = git(seed, "rev-parse", "HEAD");
    const bare = join(home, "repositories/org/repo.git");
    git(home, "clone", "--bare", seed, bare);
    const id = store.begin(
      "receipt",
      undefined,
      "fixture",
      "local",
      undefined,
      undefined,
      undefined,
      [],
      [],
      [{ name: "receipt.txt", id: crypto.randomUUID(), data: new Uint8Array([1]) }],
    );
    const keep = store.begin("invoice");
    const task = store.thread(id).task;
    store.documents.write(task, "plan", "private");
    store.append(id, { kind: "tool", name: "check", result: "private" });
    for (const t of [id, keep]) {
      store.append(t, { kind: "done", summary: "ok" });
      await work.start(t);
      await work.command(t, ["repo", "furnish", "org/repo", "shared"]);
      git(bare, "update-ref", `refs/namespaces/${store.thread(t).task}/refs/heads/shared`, sha);
      await life.action(t, "settle", life.preview(t).revision);
    }
    await life.action(id, "archive");
    expect(store.deletion.scope(task)).toEqual({ documents: 1, attachments: 1, results: 1 });
    expect(store.historySearch("receipt")).toHaveLength(1);
    const lock = join(bare, `refs/spindle/recovery/${id}.lock`);
    writeFileSync(lock, "");
    expect(await life.deleteTask(task, [id])).toBe(true);
    expect(store.historySearch("receipt")).toEqual([]);
    expect(store.deletion.scope(task)).toEqual({ documents: 0, attachments: 0, results: 0 });
    expect(git(bare, "for-each-ref", `refs/namespaces/${task}/`)).toBe("");
    work.close();
    store.close();
    rmSync(lock);
    store = openStore(path);
    work = bridge(home, store, () => {});
    const restarted = lifecycle(home, store, work, () => {});
    expect(store.deletion.pending()).toHaveLength(1);
    expect(restarted.retryDeletion()).toBe(false);
    expect(restarted.retryDeletion()).toBe(false);
    expect(store.historySearch("receipt")).toEqual([]);
    expect(store.historySearch("invoice")).toHaveLength(1);
    expect(git(bare, "for-each-ref", `refs/spindle/recovery/${id}`)).toBe("");
    expect(
      git(bare, "rev-parse", `refs/namespaces/${store.thread(keep).task}/refs/heads/shared`),
    ).toBe(sha);
    git(bare, "gc", "--prune=now");
    await restarted.action(keep, "reopen");
    const checkout = join(work.workspace(keep), "org--repo");
    expect(git(checkout, "rev-parse", "HEAD")).toBe(sha);
    expect(readFileSync(join(checkout, "invoice.csv"), "utf8")).toBe("saved");
  } finally {
    work.close();
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
}, 30000);

test("a sibling settling invalidates an in-flight conflict scan", async () => {
  const home = mkdtempSync("/tmp/sp-scan-");
  const store = openStore(join(home, "db"));
  const work = bridge(home, store, () => {});
  try {
    const life = lifecycle(home, store, work, () => {});
    const first = store.begin("First");
    const peer = store.begin("Peer", undefined, "fixture", "local", first);
    for (const id of [first, peer]) {
      store.append(id, { kind: "done", summary: "ok" });
      store.register(id, "org/web", "main", "base");
      work.workspace(id);
    }
    const task = store.thread(first).task;
    const scan = life.conflicts(task);
    store.mark(peer, true);
    await expect(scan).rejects.toThrow("Worktrees changed");
    expect(await life.conflicts(task)).toEqual({ matches: [], incomplete: [] });
  } finally {
    work.close();
    store.close();
    rmSync(home, { force: true, recursive: true });
  }
});
