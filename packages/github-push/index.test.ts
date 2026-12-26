import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { publication } from "./index";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { force: true, recursive: true });
  vi.unstubAllEnvs();
});
const request = { id: "user", repo: "acme/web" };
function fixture() {
  const home = mkdtempSync("/tmp/spindle-push-");
  homes.push(home);
  const bare = join(home, "repositories/acme/web.git"),
    url = join(home, "remote.git");
  mkdirSync(bare, { recursive: true });
  function git(...args: string[]) {
    return execFileSync("git", args, {
      cwd: home,
      encoding: "utf8",
      env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    }).trim();
  }
  git("init", "-qb", "main");
  function commit(value: string) {
    writeFileSync(join(home, "orders"), `${value}\n`);
    git("add", "orders");
    git("-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-qm", value);
    return git("rev-parse", "HEAD");
  }
  const base = commit("base");
  git("clone", "-q", "--bare", ".", url);
  git("--git-dir", url, "branch", "keep");
  const one = commit("first");
  const two = commit("second");
  git("clone", "-q", "--bare", ".", bare);
  const local = (sha: string) =>
    git("--git-dir", bare, "update-ref", "refs/namespaces/task/refs/heads/orders", sha);
  local(one);
  const lookup = vi.fn(async () => ({ id: 1, url, target: "main" }));
  const restart = () => publication(home, () => ({ branch: "orders", task: "task" }), lookup);
  const show = () => git("--git-dir", url, "show-ref");
  return { local, one, two, lookup, show, restart, base, git, home, url };
}
test("rejects stale and replayed confirmations, pushes only the reviewed shared commit", async () => {
  const { restart, one, two, base, local, show, lookup } = fixture();
  const run = restart(),
    before = show();
  const first = await run(request);
  expect(first).toMatchObject({ head: one, base, status: "ready" });
  expect(first.files[0].patch).not.toContain("second");
  local(two);
  await expect(run(request, first.token)).rejects.toThrow("changed");
  await expect(run(request, first.token)).rejects.toThrow("expired");
  expect(show()).toBe(before);
  const next = await run(request);
  expect((await run(request, next.token)).status).toBe("current");
  expect(show().split("\n")).toEqual(
    [...before.split("\n"), `${two} refs/heads/orders`].sort((a, b) =>
      a.slice(40).localeCompare(b.slice(40)),
    ),
  );
  expect((await restart()(request)).status).toBe("current");
  lookup.mockRejectedValueOnce(Error("offline"));
  expect(await run(request)).toMatchObject({ status: "stale", token: "", base: two });
});
test("a lost successful reply survives restart and reconciles without another transfer", async () => {
  const { home, one, two, local, show, restart } = fixture();
  const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  writeFileSync(
    join(home, "git"),
    `#!/bin/sh
for arg do
 if [ "$arg" = push ]; then
   mkdir "${home}/attempt" || { touch "${home}/replay"; exit 1; }
   "${real}" "$@"
   exit 1
 fi
done
exec "${real}" "$@"`,
    { mode: 0o700 },
  );
  vi.stubEnv("PATH", `${home}:${process.env.PATH}`);
  const run = restart();
  const first = await run(request);
  expect((await run(request, first.token)).status).toBe("unknown");
  expect(show()).toContain(`${one} refs/heads/orders`);
  local(two);
  const again = restart();
  expect(await again(request)).toMatchObject({
    status: "reconciled",
    remote: one,
    head: two,
    token: "",
  });
  expect(await again(request)).toMatchObject({ status: "ready", base: one });
  expect(show()).toContain(`${one} refs/heads/orders`);
  expect(existsSync(join(home, "replay"))).toBe(false);
});
test("remote races, repository changes and unauthorized checkouts cannot publish", async () => {
  const { git, url, base, lookup, restart, home } = fixture();
  const run = restart(),
    preview = await run(request);
  git("--git-dir", url, "branch", "orders", base);
  await expect(run(request, preview.token)).rejects.toThrow("changed");
  lookup.mockResolvedValueOnce({ id: 2, url, target: "main" });
  await expect(run(request)).rejects.toThrow("identity");
  await expect(
    publication(
      home,
      () => {
        throw Error("blocked");
      },
      lookup,
    )(request),
  ).rejects.toThrow();
  expect(git("--git-dir", url, "rev-parse", "orders")).toBe(base);
});

test("fast-forwards an existing branch and blocks divergence", async () => {
  const { git, url, local, restart, two, one, show } = fixture();
  const run = restart();
  await run(request, (await run(request)).token);
  local(two);
  const second = await run(request);
  expect(second).toMatchObject({ base: one, head: two, status: "ready" });
  await run(request, second.token);
  expect(git("--git-dir", url, "rev-parse", "orders")).toBe(two);
  local(one);
  const before = show();
  expect(await run(request)).toMatchObject({ status: "diverged", token: "" });
  expect(show()).toBe(before);
});

test("a local publication and server restarts alone do not contact GitHub", async () => {
  const { restart, lookup, local, two, show } = fixture();
  const before = show();
  restart();
  local(two);
  restart();
  expect(lookup).not.toHaveBeenCalled();
  expect(show()).toBe(before);
});

test("requires the exact namespaced branch, not a similarly named local ref", async () => {
  const { home, git, one, restart, lookup } = fixture();
  const bare = join(home, "repositories/acme/web.git");
  const ref = "refs/namespaces/task/refs/heads/orders";
  git("--git-dir", bare, "update-ref", "-d", ref);
  git("--git-dir", bare, "update-ref", `refs/heads/${ref}`, one);
  await expect(restart()(request)).rejects.toThrow("Publish this branch to Spindle");
  expect(lookup).not.toHaveBeenCalled();
});
test("bare store URL rewrites cannot redirect a reviewed transfer", async () => {
  const { home, git, url, one, restart, show } = fixture();
  const other = join(home, "other.git");
  git("clone", "--bare", "-q", url, other);
  git(
    "--git-dir",
    join(home, "repositories/acme/web.git"),
    "config",
    `url.${other}.pushInsteadOf`,
    url,
  );
  const run = restart();
  const review = await run(request);
  expect((await run(request, review.token)).status).toBe("current");
  expect(show()).toContain(`${one} refs/heads/orders`);
  expect(git("--git-dir", other, "show-ref")).not.toContain("refs/heads/orders");
});

test("tracking reads preserve push authorization and the cached head after restart", async () => {
  const { restart, base, one, lookup, show } = fixture();
  const run = restart();
  const before = show();
  const preview = await run(request);
  expect(await run.track(request)).toMatchObject({ baseline: base, tip: "", stale: false });
  expect(show()).toBe(before);
  await run(request, preview.token);
  lookup.mockRejectedValueOnce(Error("offline"));
  expect(await restart().track(request)).toMatchObject({ baseline: one, tip: one, stale: true });
});

test("a deleted GitHub branch keeps its last review baseline even across push previews", async () => {
  const { restart, one, git, url, lookup } = fixture();
  const run = restart();
  await run(request, (await run(request)).token);
  git("--git-dir", url, "update-ref", "-d", "refs/heads/orders");
  expect(await run.track(request)).toMatchObject({ tip: one, stale: true });
  expect(await run(request)).toMatchObject({ remote: "", status: "ready" });
  lookup.mockRejectedValueOnce(Error("offline"));
  expect(await restart().track(request)).toMatchObject({ tip: one, stale: true });
  git("--git-dir", url, "update-ref", "refs/heads/orders", one);
  expect(await restart().track(request)).toMatchObject({ tip: one, stale: false });
});
