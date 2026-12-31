import { join } from "node:path";
import { checkoutPath } from "@spindle/local-git";
import type { Candidate, Scan } from "./conflicts";
import { type Repository, shadow } from "./index";
import { overlaps } from "./overlaps";

type Checkout = { thread: Candidate; repo: Repository };
type Git = (...args: string[]) => string;

function snapshot(git: Git) {
  const head = git("rev-parse", "--verify", "HEAD^{commit}");
  if (git("ls-files", "-u") || /^[a-zS] /m.test(git("ls-files", "-v")))
    throw Error("Unsupported index");
  git("add", "-A");
  return { head, tree: git("write-tree") };
}

function compare(home: string, scratch: string, a: Checkout, b: Checkout, scan: Scan) {
  const repo = a.repo.repo;
  const first = a.thread.id,
    second = b.thread.id;
  const objects = join(checkoutPath(a.thread.cwd, repo), ".git", "objects");
  const inspect = <T>(c: Checkout, fn: (git: Git) => T) =>
    shadow(
      home,
      c.thread.cwd,
      c.thread,
      c.repo,
      fn,
      undefined,
      c === b ? objects : undefined,
      scratch,
    );
  const matches: Scan["matches"] = [];
  inspect(a, (gitA) =>
    inspect(b, (gitB) => {
      const left = snapshot(gitA),
        right = snapshot(gitB);
      const base = gitB("merge-base", "--all", left.head, right.head);
      if (!/^[a-f0-9]{40,64}$/.test(base)) throw Error("Ambiguous base");
      const paths = (git: Git, tree: string) =>
        git("diff", "--no-renames", "--name-only", "-z", base, tree).split("\0").filter(Boolean);
      const other = new Set(paths(gitB, right.tree));
      const patch = (git: Git, tree: string, path: string) =>
        git(
          "diff",
          "--no-ext-diff",
          "--no-textconv",
          "--no-renames",
          "-U1",
          base,
          tree,
          "--",
          path,
        );
      for (const path of paths(gitA, left.tree)) {
        if (!other.has(path)) continue;
        if (path.includes("�")) throw Error("Invalid path");
        const l = patch(gitA, left.tree, path),
          r = patch(gitB, right.tree, path);
        if (!l.includes("\n@@ ") || !r.includes("\n@@ ") || l.includes("�") || r.includes("�")) {
          scan.incomplete.push(repo);
          continue;
        }
        for (const edit of overlaps(l, r)) {
          if (matches.length >= 100 || edit.left.length + edit.right.length > 32000)
            throw Error("Large comparison");
          matches.push({ repo, path, base, first, second, ...edit });
        }
      }
      for (const [c, initial] of [
        [a, left],
        [b, right],
      ] as const) {
        const current = inspect(c, snapshot);
        if (initial.head !== current.head || initial.tree !== current.tree)
          throw Error("Workspace changed");
      }
    }),
  );
  scan.matches.push(...matches);
}

process.once(
  "message",
  ({ home, threads, scratch }: { home: string; scratch: string; threads: Candidate[] }) => {
    const scan: Scan = { matches: [], incomplete: [] };
    const checkouts = threads.flatMap((thread) => thread.repos.map((repo) => ({ thread, repo })));
    for (const [name, group] of Map.groupBy(checkouts, (c) => c.repo.repo)) {
      for (const [i, a] of group.entries())
        for (const b of group.slice(i + 1)) {
          try {
            compare(home, scratch, a, b, scan);
          } catch {
            scan.incomplete.push(name);
          }
        }
    }
    scan.incomplete = [...new Set(scan.incomplete)];
    process.send?.(scan);
  },
);
