import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { review } from "./index";

test("a failed multi-repository capture keeps the entire previous turn", () => {
  const home = mkdtempSync("/tmp/sp3-turn-");
  const cwd = join(home, "thread");
  const git = (path: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=test", "-c", "user.email=t@example.test", ...args], {
      cwd: path,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  try {
    mkdirSync(cwd);
    const repos = ["api", "web"].map((name) => {
      const path = join(cwd, `org--${name}`);
      git(cwd, "init", "-b", "main", path);
      writeFileSync(join(path, "file"), "base");
      git(path, "add", ".");
      git(path, "commit", "-m", "base");
      git(home, "clone", "--bare", path, join(home, "repositories/org", `${name}.git`));
      writeFileSync(join(path, "file"), "before");
      return { repo: `org/${name}`, branch: "main", base: git(path, "rev-parse", "HEAD") };
    });
    const t = { id: "test", task: "task", repos };
    review(home, cwd, t, "turn", true);
    for (const name of ["api", "web"]) writeFileSync(join(cwd, `org--${name}`, "file"), "after");
    const last = review(home, cwd, t, "turn");
    expect(last.files).toHaveLength(2);
    expect(last.files[0].patch).toContain("-before");
    for (const mode of ["uncommitted", "all"] as const)
      expect(review(home, cwd, t, mode).files[0].patch).toContain("-base");
    const refs = repos.map((r) => ({
      ...r,
      task: t.task,
      baseline: r.base,
      tip: "",
      target: "release",
      id: 7,
      stale: false,
    }));
    const before = review(home, cwd, t, "unpushed", false, refs);
    expect(before.files[0].patch).toContain("-base");
    expect(before.comparisons[0].base).toBe(repos[0].base);
    refs[0].tip = refs[0].baseline;
    expect(review(home, cwd, t, "unpushed", false, refs).revision).not.toBe(before.revision);
    const web = join(cwd, "org--web");
    renameSync(web, `${web}.away`);
    expect(() => review(home, cwd, t, "turn", true)).toThrow();
    renameSync(`${web}.away`, web);
    expect(review(home, cwd, t, "turn")).toEqual(last);
  } finally {
    rmSync(home, { force: true, recursive: true });
  }
}, 15000);
