import { execFile } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { name } from "@spindle/repo-catalog";

const exec = promisify(execFile);
export function directory(path: string, create = false) {
  if (create) mkdirSync(path, { recursive: true, mode: 0o700 });
  if (!lstatSync(path).isDirectory()) throw Error("Unsafe directory");
  return path;
}
export function serialize() {
  const queue = new Map<string, Promise<unknown>>();
  return async function locked<T>(key: string, work: () => Promise<T>) {
    const previous = queue.get(key);
    const current = Promise.resolve(previous)
      .catch(() => {})
      .then(work);
    queue.set(key, current);
    try {
      return await current;
    } finally {
      if (queue.get(key) === current) queue.delete(key);
    }
  };
}
async function git(cwd: string, ...args: string[]) {
  const { stdout } = await exec(
    "git",
    ["-c", "core.hooksPath=/dev/null", "-c", "gc.auto=0", ...args],
    {
      cwd,
      timeout: 120000,
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_TERMINAL_PROMPT: "0",
      },
    },
  );
  return stdout.trim();
}
export function barePath(root: string, repo: string) {
  const [org, project] = name(repo).split("/");
  return join(directory(join(root, org), true), `${project}.git`);
}
export function checkoutPath(cwd: string, repo: string) {
  return join(directory(cwd), name(repo).replace("/", "--"));
}
export class DownloadError extends Error {}
export async function furnish(
  root: string,
  cwd: string,
  repo: string,
  task: string,
  reserve: (branch: string, base: string) => void,
  requested?: string,
  reservedBase?: string,
  canClone: () => boolean = () => false,
  localOnly = false,
) {
  const bare = barePath(root, repo);
  const target = checkoutPath(cwd, repo);
  const branch = requested ?? `task-${task}`;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,160}$/.test(branch)) throw Error("Invalid branch");
  await git(root, "check-ref-format", "--branch", branch);
  const stage = mkdtempSync(join(root, ".stage-"));
  try {
    if (!lstatSync(bare, { throwIfNoEntry: false })) {
      if (localOnly || !canClone()) throw Error("Owner is no longer trusted.");
      const temp = join(stage, "bare");
      try {
        await exec("gh", ["repo", "clone", repo, temp, "--", "--bare"], {
          cwd: root,
          timeout: 120000,
        });
      } catch {
        throw new DownloadError("Could not download repository.");
      }
      await git(temp, "config", "spindle.managed", "true");
      if (localOnly || !canClone()) throw Error("Owner is no longer trusted.");
      renameSync(temp, bare);
    }
    directory(bare);
    if (
      !localOnly &&
      !reservedBase &&
      (await git(bare, "config", "--local", "--get", "spindle.managed").catch(() => "")) === "true"
    ) {
      await git(
        bare,
        "-c",
        "credential.helper=!gh auth git-credential",
        "fetch",
        "--no-tags",
        "origin",
        "+refs/heads/*:refs/heads/*",
      );
    }
    const ref = `refs/namespaces/${task}/refs/heads/${branch}`;
    const existing = await git(bare, "show-ref", "--verify", "--hash", ref).catch(() => "");
    const base =
      reservedBase || existing || (await git(bare, "rev-parse", "--verify", "HEAD^{commit}"));
    const temp = join(stage, "checkout");
    await git(stage, "clone", "--local", "--no-checkout", "--no-tags", bare, temp);
    await git(temp, "remote", "remove", "origin");
    await git(temp, "remote", "add", "spindle", `spindle::${repo}`);
    await git(temp, "checkout", "-B", branch, base);
    if (existing) await git(temp, "update-ref", `refs/remotes/spindle/${branch}`, base);
    directory(cwd);
    if (lstatSync(target, { throwIfNoEntry: false }))
      throw Error("Destination occupied. Move it before furnishing.");
    reserve(branch, base);
    renameSync(temp, target);
    return { repo, branch, base };
  } finally {
    // Cleanup must never change the outcome of the atomic checkout rename.
    try {
      rmSync(stage, { recursive: true, force: true });
    } catch {
      console.warn("Could not remove repository staging directory", stage);
    }
  }
}
