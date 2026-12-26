import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PushReview as Preview } from "@spindle/api-contracts";
import { barePath, directory } from "@spindle/local-git";
import { name } from "@spindle/repo-catalog";
import { discover, gitStore } from "./git";

type Context = { task: string; branch: string };
type Tracking = {
  baseline: string;
  id: number;
  target: string;
  tip: string;
  lastTip?: string;
  pending?: string;
};
type Request = { id: string; repo: string; pull?: boolean };
function hash(...parts: string[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
class Failure extends Error {}
function fail(message: string): never {
  throw new Failure(message);
}
export function publication(
  home: string,
  authorize: (id: string, repo: string) => Context,
  lookup = discover,
) {
  const root = directory(join(home, "repositories"), true);
  const cache = directory(join(home, "publication"), true);
  const approvals = new Map<string, { token: string; revision: string; expires: number }>();
  async function prepare(
    stage: string,
    { id, repo }: Request,
    purpose: "track" | "publish",
    token?: string,
  ) {
    const { task, branch } = authorize(id, name(repo));
    const key = hash(task, repo, branch);
    const ticket = approvals.get(id + key);
    const path = join(cache, key);
    const ref = `refs/heads/${branch}`;
    const source = `refs/namespaces/${task}/${ref}`;
    const store = gitStore(stage, directory(barePath(root, repo)));
    const { git, head, remote } = store;
    function save(record: Tracking) {
      const tmp = `${path}.${randomUUID()}`;
      writeFileSync(tmp, JSON.stringify(record), { mode: 0o600, flush: true });
      renameSync(tmp, path);
    }
    if (token) {
      if (!ticket || token !== ticket.token || ticket.expires < Date.now())
        fail("Confirmation expired. Review again.");
      approvals.delete(id + key);
    }
    // Only objects are shared. Remote operations must never inherit repository
    // URL rewrites, credential helpers, remote configuration or hooks.
    await git("init", "--bare", "--template=", ".");
    await git("check-ref-format", ref);
    const local =
      purpose === "track"
        ? ""
        : await head(source).catch(() =>
            fail("Publish this branch to Spindle before pushing to GitHub."),
          );
    const saved: Tracking | undefined = existsSync(path)
      ? JSON.parse(readFileSync(path, "utf8"))
      : undefined;
    async function inspect() {
      const destination = await lookup(repo);
      const targetRef = `refs/heads/${destination.target}`;
      await git("check-ref-format", targetRef);
      if (ref === targetRef) fail("Choose a task branch other than the GitHub default branch.");
      if (saved && saved.id !== destination.id) fail("GitHub repository identity changed.");
      const tip = await remote(destination.url, ref);
      const target = tip || (await remote(destination.url, targetRef));
      if (!target) throw Error();
      await git(
        "fetch",
        "--no-tags",
        "--no-write-fetch-head",
        "--no-recurse-submodules",
        destination.url,
        tip ? ref : targetRef,
      );
      await head(target);
      return {
        url: destination.url,
        record: {
          id: destination.id,
          target: destination.target,
          tip,
          baseline: target,
          lastTip: tip || saved?.tip || saved?.lastTip,
        },
      };
    }
    const live = await inspect().catch((error) => {
      if (error instanceof Failure) throw error;
      return undefined;
    });
    const tracking: Tracking | undefined = live?.record ?? saved;
    if (!tracking)
      fail("Cannot read GitHub. Check gh sign-in, repository access and connectivity.");
    return {
      context: { task, branch, key, source, ref },
      store,
      local,
      ticket,
      save,
      saved,
      live,
      tracking,
    };
  }
  async function run(
    stage: string,
    { id, repo, pull }: Request,
    token?: string,
    preserve = false,
  ): Promise<Preview> {
    const { context, store, local, ticket, save, saved, live, tracking } = await prepare(
      stage,
      { id, repo },
      "publish",
      token,
    );
    const { task, branch, key, source, ref } = context;
    const { git, head, files, remote } = store;
    const { target, tip } = tracking;
    let base = tip || (await git("merge-base", tracking.baseline, local)).trim();
    if (pull && tip && live) {
      const targetRef = `refs/heads/${target}`;
      const targetTip = await remote(live.url, targetRef);
      await git(
        "fetch",
        "--no-tags",
        "--no-write-fetch-head",
        "--no-recurse-submodules",
        live.url,
        targetRef,
      );
      base = (await git("merge-base", await head(targetTip), local)).trim();
    }
    const revision = hash(key, String(tracking.id), target, base, tip, local);
    const result: Preview = {
      repo,
      branch,
      head: local,
      base,
      target,
      remote: tip,
      revision,
      files: [],
      status: "ready",
      token: "",
    };
    if (!live) {
      if (token) fail("Could not verify GitHub. Refresh before pushing.");
      result.status = saved?.pending ? "unknown" : "stale";
    } else {
      if (saved?.pending) {
        result.status = tip === saved.pending ? "reconciled" : "rejected";
      } else if (tip === local) result.status = "current";
      else if (tip && (await git("merge-base", tip, local).catch(() => "")).trim() !== tip)
        result.status = "diverged";
      save(live.record);
    }
    if (!token) {
      if (result.status !== "diverged") result.files = await files(repo, base, local);
      if (!preserve && result.status === "ready") {
        result.token = randomUUID();
        approvals.set(id + key, { token: result.token, revision, expires: Date.now() + 600000 });
      }
      return result;
    }
    if (!live || result.status !== "ready" || revision !== ticket?.revision)
      fail("Shared branch or GitHub changed. Review the new commit.");
    const latest = await head(source);
    const current = authorize(id, repo);
    if (current.task !== task || current.branch !== branch || latest !== local)
      fail("Shared branch changed. Refresh and review again.");
    save({ ...live.record, pending: local });
    // The destination must still match the reviewed ref. Ancestry was checked above.
    try {
      await git(
        "push",
        "--no-follow-tags",
        "--recurse-submodules=no",
        `--force-with-lease=${ref}:${tip}`,
        live.url,
        `${local}:${ref}`,
      );
    } catch {
      result.status = "unknown";
      return result;
    }
    save({ ...live.record, tip: local, baseline: local });
    result.status = "current";
    result.remote = local;
    return result;
  }
  async function staged<T>(fn: (stage: string) => Promise<T>) {
    const stage = mkdtempSync(join(cache, ".git-"));
    try {
      return await fn(stage);
    } catch (e) {
      throw Error(
        e instanceof Failure
          ? e.message
          : "Unable to verify publication. Check repository access and refresh.",
      );
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  }
  async function track(request: Request) {
    return staged(async (stage) => {
      const { context, tracking, live, saved, save } = await prepare(stage, request, "track");
      const { task, branch } = context;
      const current = authorize(request.id, request.repo);
      if (current.task !== task || current.branch !== branch) fail("Repository changed. Refresh.");
      // Only an explicit push check can reconcile an interrupted transfer.
      if (live) save({ ...live.record, pending: saved?.pending });
      // A deleted destination is not a first push. Keep the last observed head
      // for review, while explicit publication still leases the actual absent ref.
      const { baseline, target, id } = tracking;
      const tip = tracking.tip || tracking.lastTip || "";
      return {
        repo: request.repo,
        branch,
        task,
        baseline: tip || baseline,
        tip,
        target,
        id,
        stale: !live || tip !== tracking.tip,
      };
    });
  }
  return Object.assign(
    (request: Request, token?: string, preserve = false) =>
      staged((stage) => run(stage, request, token, preserve)),
    { track },
  );
}
export { findPull, openPull, RateLimited, reopenPull, submitMerge, usesQueue } from "./pulls";
export { readSignals } from "./signals";
