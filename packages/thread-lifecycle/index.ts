import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { openStore } from "@spindle/conversation-store";
import { checkoutPath, furnish } from "@spindle/local-git";
import type { bridge } from "@spindle/workspace-bridge";
import {
  cache,
  central,
  fingerprint,
  inspect,
  review,
  scanConflicts,
  shadow,
  type Thread,
} from "@spindle/workspace-inspection";

import { resumeDeletion } from "./deletion";

type Store = ReturnType<typeof openStore>;
type Bridge = ReturnType<typeof bridge>;
export function lifecycle(
  home: string,
  store: Store,
  work: Bridge,
  stop: (id: string) => void,
  afterRecord = () => {},
) {
  const busy = new Set<string>();
  function available(id: string) {
    const t = store.thread(id);
    if (t.settled || busy.has(id)) throw Error("Workspace unavailable");
    return t;
  }
  function preview(id: string) {
    const t = available(id);
    if (t.working) throw Error("Wait for the current turn to finish");
    return inspect(home, work.workspace(id), t);
  }
  function settle(t: Thread, cwd: string, revision: string, discard: boolean) {
    const check = inspect(home, cwd, t);
    if (check.revision !== revision) throw Error("Workspace changed. Inspect again.");
    if (check.losses.length && !discard) throw Error("Discard confirmation required");
    for (const [index, r] of t.repos.entries()) {
      const { git } = central(home, t, r);
      const sha = check.points[index].sha;
      git("update-ref", `refs/spindle/recovery/${t.id}`, sha);
      if (git("rev-parse", `refs/spindle/recovery/${t.id}`) !== sha)
        throw Error("Restore verification failed");
    }
    const retired = join(home, `retired-${t.id}`);
    if (existsSync(retired)) throw Error("Earlier cleanup requires recovery");
    store.mark(t.id, true, check.points);
    try {
      afterRecord();
      renameSync(cwd, retired);
      if (inspect(home, retired, t).revision !== revision)
        throw Error("Workspace changed. Inspect again.");
    } catch (error) {
      if (existsSync(retired) && !existsSync(cwd)) renameSync(retired, cwd);
      store.mark(t.id, false);
      throw error;
    }
    rmSync(cache(home, t.id), { recursive: true, force: true });
    rmSync(retired, { recursive: true });
  }
  function fork(t: Thread, cwd: string, kind: string, title: string) {
    const id = randomUUID();
    const target = work.workspace(id);
    const before = fingerprint(cwd);
    try {
      if (kind !== "clean") {
        const repos = new Set(t.repos.map((r) => checkoutPath(cwd, r.repo)));
        if (kind === "full")
          for (const f of readdirSync(cwd)) {
            if (f !== ".s" && f !== ".spindle" && !repos.has(join(cwd, f)))
              cpSync(join(cwd, f), join(target, f), { recursive: true, verbatimSymlinks: true });
          }
        for (const r of t.repos)
          shadow(home, cwd, t, r, (git, meta) => {
            const source = checkoutPath(cwd, r.repo);
            const dest = checkoutPath(target, r.repo);
            mkdirSync(dest);
            if (kind === "full") {
              for (const f of readdirSync(source))
                if (f.toLowerCase() !== ".git")
                  cpSync(join(source, f), join(dest, f), {
                    recursive: true,
                    verbatimSymlinks: true,
                  });
            } else {
              git("read-tree", "--reset", "HEAD");
              git(
                "checkout-index",
                "--all",
                "--force",
                "--ignore-skip-worktree-bits",
                `--prefix=${dest}/`,
              );
            }
            const dst = join(dest, ".git");
            cpSync(meta, dst, { recursive: true });
            cpSync(join(source, ".git/objects"), join(dst, "objects"), { recursive: true });
            writeFileSync(
              join(dst, "config"),
              `[core]
  repositoryformatversion = 0
  bare = false
[remote "spindle"]
  url = spindle::${r.repo}
  fetch = +refs/heads/*:refs/remotes/spindle/*
`,
            );
          });
      }
      if (before !== fingerprint(cwd)) throw Error("Workspace changed during fork");
      store.fork(id, t.id, title, kind !== "clean");
      return id;
    } catch (error) {
      rmSync(target, { recursive: true, force: true });
      throw error;
    }
  }
  async function restore(t: Thread, cwd: string, rebase: boolean, replacement?: string) {
    const stage = mkdtempSync(join(home, ".restore-"));
    try {
      if (existsSync(join(home, `retired-${t.id}`)))
        throw Error("Cleanup interrupted. Retained workspace requires inspection.");
      if (!rebase && readdirSync(cwd).length)
        throw Error("Existing files retained. Inspect workspace before reopening.");
      for (const r of t.repos) {
        const { tip, git } = central(home, t, r);
        const sha = rebase ? (tip ?? r.restore ?? r.base) : (r.restore ?? r.base);
        git("cat-file", "-e", `${sha}^{commit}`);
        await work.lock(r.repo, () =>
          furnish(join(home, "repositories"), stage, r.repo, t.task, () => {}, r.branch, sha),
        );
      }
      if (rebase) {
        const check = inspect(home, cwd, t);
        if (check.losses.length || check.points.some((p, i) => p.sha !== t.repos[i].restore))
          return false;
        const backup = join(home, `previous-${t.id}`);
        if (existsSync(backup)) throw Error("Previous checkout retained. Inspect before retrying.");
        renameSync(cwd, backup);
        try {
          if (inspect(home, backup, t).revision !== check.revision) throw Error("Checkout changed");
          renameSync(stage, cwd);
        } catch (e) {
          renameSync(backup, cwd);
          throw e;
        }
        rmSync(backup, { recursive: true });
      } else {
        renameSync(stage, cwd);
        try {
          store.mark(t.id, false, [], replacement);
        } catch (error) {
          renameSync(cwd, stage);
          mkdirSync(cwd);
          throw error;
        }
      }
      return true;
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  }
  function assertIdle(id: string) {
    if (busy.has(id)) throw Error("Workspace busy");
  }
  const retryDeletion = () => resumeDeletion(home, store, work.workspacePath);
  function checkDeletion(task: string, confirmed: string[]) {
    const group = store.taskThreads(task);
    const ids = new Set(confirmed);
    if (!group.length || group.length !== ids.size || group.some((t) => !ids.has(t.id)))
      throw Error("Task changed. Check the threads and confirm again.");
    for (const t of group) {
      if (t.working) throw Error("Wait for all threads in this task to finish.");
    }
    return group;
  }
  async function deleteTask(task: string, confirmed: string[]) {
    const group = checkDeletion(task, confirmed);
    const ids = new Set(confirmed);
    for (const id of ids) assertIdle(id);
    for (const id of ids) busy.add(id);
    try {
      for (const id of ids) work.stop(id);
      await Promise.all(group.map((t) => stop(t.id)));
      checkDeletion(task, confirmed);
      store.purgeTask(task);
    } catch (error) {
      await Promise.allSettled(group.filter((t) => !t.settled).map((t) => work.start(t.id)));
      throw error;
    } finally {
      for (const id of ids) busy.delete(id);
    }
    return retryDeletion();
  }
  async function action(id: string, op: string, value = "", discard = false) {
    const t = store.thread(id);
    assertIdle(id);
    if (op === "archive") {
      store.archive.manual(id);
      return;
    }
    if (op === "rename" || op === "task") {
      if (!value.trim()) throw Error("Enter a title");
      store.rename(id, value.trim(), op === "task");
      return;
    }
    if (t.settled !== (op === "reopen")) throw Error("Invalid thread state");
    if (op === "snooze") {
      if (!Number.isSafeInteger(Number(value))) throw Error("Invalid time");
      store.snooze(id, Number(value));
      return;
    }
    const cwd = work.workspace(id);
    if (op === "editor") {
      await promisify(execFile)("code", [cwd]);
      return;
    }
    if (t.working) throw Error("Wait for the current turn to finish");
    busy.add(id);
    try {
      work.stop(id);
      await stop(id);
      if (op === "settle") settle(t, cwd, value, discard);
      else if (op === "reopen") await restore(t, cwd, false, value || undefined);
      else if (op === "rebase") {
        if (!(await restore(t, cwd, true))) return "agent";
      } else return fork(t, cwd, op, value.trim() || `Fork of ${t.title}`);
    } finally {
      busy.delete(id);
      if (!store.thread(id).settled) await work.start(id);
    }
  }
  function newer(id: string) {
    const t = available(id);
    return t.repos
      .filter(
        (r) =>
          r.restore &&
          central(home, t, r).tip &&
          central(home, t, r).tip !== r.restore &&
          shadow(home, work.workspace(id), t, r, (git) => git("rev-parse", "HEAD") === r.restore),
      )
      .map((r) => r.repo);
  }
  function candidates(task: string) {
    const threads = store.taskThreads(task).filter((t) => !t.settled && !t.archived);
    const counts = new Map<string, number>();
    for (const t of threads)
      for (const r of t.repos) counts.set(r.repo, (counts.get(r.repo) ?? 0) + 1);
    return threads.flatMap((t) => {
      const repos = t.repos.filter((r) => (counts.get(r.repo) ?? 0) > 1);
      if (!repos.length) return [];
      available(t.id);
      return [{ id: t.id, task, repos, cwd: work.workspacePath(t.id) }];
    });
  }
  return {
    async conflicts(task: string) {
      const initial = candidates(task);
      if (!initial.length) return { matches: [], incomplete: [] };
      const result = await scanConflicts(home, initial);
      if (JSON.stringify(initial) !== JSON.stringify(candidates(task)))
        throw Error("Worktrees changed. Retry the scan.");
      return result;
    },
    assertIdle,
    retryDeletion,
    deleteTask,
    available,
    action,
    preview,
    newer,
    review: (
      id: string,
      mode: Parameters<typeof review>[3],
      record = false,
      tracking?: Parameters<typeof review>[5],
    ) => {
      const t = available(id);
      return review(home, work.workspace(id), t, mode, record, tracking);
    },
  };
}
