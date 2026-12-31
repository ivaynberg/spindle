import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { delimiter, join } from "node:path";
import { barePath, checkoutPath, directory } from "@spindle/local-git";

export { scanConflicts } from "./conflicts";
export type Repository = { repo: string; branch: string; base: string; restore?: string };
export type Thread = { id: string; task: string; repos: Repository[] };
export type Mode = "unpushed" | "uncommitted" | "all" | "turn";
export const hash = (text: string) => createHash("sha256").update(text).digest("hex");
export function fingerprint(root: string) {
  const digest = createHash("sha256");
  function visit(path: string, relative: string) {
    const stat = lstatSync(path);
    digest.update(JSON.stringify([relative, stat.mode, stat.isDirectory() ? 0 : stat.size]));
    if (stat.isDirectory()) {
      for (const f of readdirSync(path).sort()) {
        if (!relative && (f === ".spindle" || f === ".s")) continue;
        visit(join(path, f), join(relative, f));
      }
    } else if (stat.isSymbolicLink()) digest.update(readlinkSync(path));
    else if (stat.isFile()) digest.update(readFileSync(path));
    else throw Error("Close active workspace processes before continuing");
  }
  visit(root, "");
  return digest.digest("hex");
}
function run(cwd: string, args: string[], extra: Record<string, string> = {}) {
  return execFileSync(
    "git",
    ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "gc.auto=0", ...args],
    {
      cwd,
      env: {
        PATH: process.env.PATH,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_LITERAL_PATHSPECS: "1",
        ...extra,
      },
      maxBuffer: 32e6,
      timeout: 30000,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  ).replace(/\n$/, "");
}
export function central(home: string, t: Thread, r: Repository) {
  const bare = directory(barePath(join(home, "repositories"), r.repo));
  const git = (...args: string[]) => run(bare, args);
  const ref = `refs/namespaces/${t.task}/refs/heads/${r.branch}`;
  const tip = git("for-each-ref", "--format=%(refname) %(objectname)", ref)
    .split("\n")
    .find((line) => line.startsWith(`${ref} `))
    ?.split(" ")[1];
  return { git, tip, bare };
}
// Git never loads config, includes, hooks or filters from the agent checkout.
export function shadow<T>(
  home: string,
  cwd: string,
  t: Thread,
  r: Repository,
  fn: (git: (...args: string[]) => string, meta: string) => T,
  objects?: string,
  previous?: string,
  scratch = home,
) {
  const path = directory(checkoutPath(cwd, r.repo));
  const src = directory(join(path, ".git"));
  for (const key of ["commondir", "worktrees", "modules", "config.worktree"]) {
    if (lstatSync(join(src, key), { throwIfNoEntry: false }))
      throw Error("Unsupported linked repository");
  }
  const tmp = mkdtempSync(join(scratch, ".inspect-"));
  try {
    run(tmp, ["init", "--quiet"]);
    const meta = join(tmp, ".git");
    for (const part of ["objects", "refs", "HEAD", "packed-refs", "index"]) {
      const from = join(src, part);
      if (!lstatSync(from, { throwIfNoEntry: false })) continue;
      function validate(file: string) {
        const stat = lstatSync(file);
        if (stat.isDirectory()) for (const f of readdirSync(file)) validate(join(file, f));
        else if (!stat.isFile()) throw Error("Unsupported Git metadata");
      }
      validate(from);
      if (part !== "objects") cpSync(from, join(meta, part), { recursive: true });
    }
    if (existsSync(join(src, "objects/info/alternates")))
      throw Error("External objects are unsupported");
    const { bare } = central(home, t, r);
    const env = {
      GIT_DIR: meta,
      GIT_WORK_TREE: path,
      GIT_OBJECT_DIRECTORY: objects ?? join(meta, "objects"),
      GIT_ALTERNATE_OBJECT_DIRECTORIES: [
        join(src, "objects"),
        join(bare, "objects"),
        ...(previous && existsSync(previous) ? [previous] : []),
      ].join(delimiter),
    };
    return fn((...args) => run(tmp, args, env), meta);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
export function inspect(home: string, cwd: string, t: Thread) {
  const before = fingerprint(cwd);
  const losses = readdirSync(cwd).filter(
    (f) => f !== ".s" && f !== ".spindle" && !t.repos.some((r) => f === r.repo.replace("/", "--")),
  );
  const points = t.repos.map((r) =>
    shadow(home, cwd, t, r, (git) => {
      const { git: origin, tip } = central(home, t, r);
      const head = git("rev-parse", "--verify", "HEAD^{commit}");
      const published = tip ?? r.restore ?? r.base;
      const sha = git("merge-base", head, published);
      origin("cat-file", "-e", `${sha}^{commit}`);
      if (head !== sha) losses.push(`${r.repo} · unpublished HEAD ${head.slice(0, 10)}`);
      for (const item of git("ls-files", "-v", "-z").split("\0")) {
        if (/^[a-zS] /.test(item)) losses.push(`${r.repo} · hidden index entry ${item.slice(2)}`);
      }
      const status = git("status", "--porcelain=v1", "--ignored", "--untracked-files=all", "-z");
      for (const item of status.split("\0").filter(Boolean)) losses.push(`${r.repo} · ${item}`);
      for (const ref of git("for-each-ref", "--format=%(refname) %(objectname)")
        .split("\n")
        .filter(Boolean)) {
        const [key, value] = ref.split(" ");
        if (key.startsWith("refs/remotes/spindle/") && origin("cat-file", "-t", value) === "commit")
          continue;
        if (key === origin("symbolic-ref", "HEAD") && value === origin("rev-parse", "HEAD"))
          continue;
        if (key !== `refs/heads/${r.branch}` || value !== sha) losses.push(`${r.repo} · ${key}`);
      }
      const meta = join(checkoutPath(cwd, r.repo), ".git");
      for (const key of [
        "rebase-merge",
        "rebase-apply",
        "MERGE_HEAD",
        "CHERRY_PICK_HEAD",
        "index.lock",
        "worktrees",
        "modules",
      ])
        if (existsSync(join(meta, key)))
          throw Error("Finish active Git operations before settlement");
      return { repo: r.repo, sha };
    }),
  );
  if (before !== fingerprint(cwd)) throw Error("Workspace changed during inspection");
  return { points, losses, revision: hash(JSON.stringify([before, points, losses])) };
}
export function cache(home: string, id: string) {
  return join(home, "turns", id);
}
type Tracking = {
  repo: string;
  branch: string;
  task: string;
  baseline: string;
  tip: string;
  target: string;
  id: number;
  stale: boolean;
};
export function review(
  home: string,
  cwd: string,
  t: Thread,
  mode: Mode,
  record = false,
  tracking: Tracking[] = [],
) {
  const current = cache(home, t.id);
  const stage = mkdtempSync(join(directory(join(home, "turns"), true), ".capture-"));
  const previous = `${current}.previous`;
  try {
    if (existsSync(previous) && !existsSync(current)) renameSync(previous, current);
    const result = compare(home, cwd, t, mode, record, stage, tracking);
    if (record) {
      if (existsSync(previous)) rmSync(previous, { recursive: true });
      if (existsSync(current)) renameSync(current, previous);
      try {
        renameSync(stage, current);
      } catch (e) {
        if (existsSync(previous)) renameSync(previous, current);
        throw e;
      }
      rmSync(previous, { recursive: true, force: true });
    }
    return result;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
function compare(
  home: string,
  cwd: string,
  t: Thread,
  mode: Mode,
  record: boolean,
  stage: string,
  tracking: Tracking[],
) {
  const comparisons: {
    repo: string;
    branch: string;
    head: string;
    base: string;
    target: string;
    remote: string;
    stale: boolean;
  }[] = [];
  const revisions: string[] = [];
  const files: { repo: string; path: string; patch: string }[] = [];
  for (const r of t.repos) {
    const folder = join(cache(home, t.id), r.repo);
    const objects = directory(join(stage, r.repo, "objects"), true);
    shadow(
      home,
      cwd,
      t,
      r,
      (git) => {
        const head = git("rev-parse", "HEAD");
        const index = record ? "" : hash(git("ls-files", "--stage", "-z"));
        git("add", "-A");
        const tree = git("write-tree");
        const saved = join(folder, "tree");
        if (record) {
          writeFileSync(join(stage, r.repo, "tree"), tree);
          return;
        }
        let base = r.base;
        if (mode === "unpushed") {
          const info = tracking.find(
            (x) => x.repo === r.repo && x.branch === r.branch && x.task === t.task,
          );
          if (!info) throw Error("GitHub tracking unavailable. Refresh the comparison.");
          base = info.tip || git("merge-base", head, info.baseline);
          revisions.push(r.branch, String(info.id), info.target, info.tip);
          comparisons.push({
            repo: r.repo,
            branch: r.branch,
            head,
            base,
            target: info.target,
            remote: info.tip,
            stale: info.stale,
          });
        } else if (mode === "turn" && existsSync(saved)) base = readFileSync(saved, "utf8");
        else if (mode === "uncommitted") base = head;
        else if (mode === "all") base = central(home, t, r).git("rev-parse", "HEAD");
        revisions.push(r.repo, head, index, tree, base);
        for (const path of git("diff", "--no-renames", "--name-only", "-z", base, tree)
          .split("\0")
          .filter(Boolean)) {
          files.push({
            repo: r.repo,
            path,
            patch: git("diff", "--no-ext-diff", "--no-renames", base, tree, "--", path),
          });
        }
      },
      objects,
      record ? undefined : join(folder, "objects"),
    );
  }
  return { revision: hash(JSON.stringify(revisions)), files, comparisons };
}

// Do not follow symbolic refs into another namespace, or prune shared objects.
export function removePrivateRefs(home: string, repo: string, task: string, id: string) {
  if (![task, id].every((key) => /^[a-z0-9-]+$/.test(key))) throw Error("Invalid cleanup identity");
  const root = directory(join(home, "repositories"));
  const bare = directory(barePath(root, repo));
  const prefix = `refs/namespaces/${task}/`;
  const recovery = `refs/spindle/recovery/${id}`;
  const refs = run(bare, ["for-each-ref", "--format=%(refname)", prefix, recovery]);
  for (const ref of refs.split("\n")) {
    if (ref === recovery || ref.startsWith(prefix))
      run(bare, ["update-ref", "--no-deref", "-d", ref]);
  }
}
