import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { bridge } from "./index";

const run = promisify(execFile);
test("two tasks, three workspaces, overlapping clones, competing pushes and recovery", async () => {
  const home = mkdtempSync("/tmp/spindle-git-");
  const rows = ["first", "second", "other"].map((id) => ({
    id,
    title: id,
    task: id === "other" ? "foreign" : "shared",
    taskTitle: "demo",
    repos: [] as { repo: string; branch: string; base: string }[],
  }));
  let rejectFirst = true;
  const service = bridge(
    home,
    {
      thread(id) {
        const row = rows.find((t) => t.id === id);
        if (!row) throw Error("Unknown thread");
        return structuredClone(row);
      },
      askUser: (thread, json) => ({ thread, question: JSON.parse(json).question }),
      taskThreads: (task) => rows.filter((t) => t.task === task),
      register(id, repo, branch, base) {
        if (rejectFirst) {
          rejectFirst = false;
          throw Error("Registration failed");
        }
        rows.find((t) => t.id === id)?.repos.push({ repo, branch, base });
      },
    },
    () => {},
  );
  function command(id: string, cwd: string, bin: string, ...args: string[]) {
    return run(bin, args, {
      cwd,
      timeout: 12000,
      env: {
        ...process.env,
        PATH: `${service.workspace(id)}/.spindle:${process.env.PATH}`,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_AUTHOR_NAME: "Test",
        GIT_COMMITTER_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.test",
        GIT_COMMITTER_EMAIL: "test@example.test",
        GIT_EDITOR: "true",
      },
    }).then((r) => r.stdout.trim());
  }
  const cli = (id: string, ...args: string[]) =>
    command(id, service.workspace(id), "spindle", ...args);
  const repo = (id: string) => join(service.workspace(id), "acme--api");
  const git = (id: string, ...args: string[]) => command(id, repo(id), "git", ...args);
  async function commit(id: string, file: string, text: string) {
    writeFileSync(join(repo(id), file), `${text}\n`);
    await git(id, "add", file);
    await git(id, "commit", "-m", text);
  }
  try {
    const seed = join(home, "seed");
    mkdirSync(seed);
    const setup = (...args: string[]) => command("first", seed, "git", ...args);
    await setup("init", "-b", "main");
    writeFileSync(join(seed, "base"), "original\n");
    await setup("add", ".");
    await setup("commit", "-m", "base");
    for (const name of ["api", "web"])
      await setup("clone", "--bare", seed, join(home, "repositories/acme", `${name}.git`));
    for (const row of rows) await service.start(row.id);
    const question = JSON.stringify({ key: "scope", question: "Which orders?" });
    expect(JSON.parse(await cli("second", "decision", "ask", question))).toEqual({
      thread: "second",
      question: "Which orders?",
    });
    await expect(cli("first", "decision", "ask", "second", question)).rejects.toThrow();
    const unauthorized = await new Promise<string>((resolve, reject) => {
      const socket = connect(join(service.workspace("first"), ".s"));
      socket.once("error", reject);
      socket.on("data", (data) => {
        resolve(data.toString());
        socket.destroy();
      });
      socket.write(`${JSON.stringify({ token: "wrong", args: ["task", "show"] })}\n`);
    });
    expect(unauthorized).toContain("Unauthorized");
    const size = async () => Number((await run("du", ["-sk", home])).stdout.split(/\s/)[0]);
    const before = await size();
    expect(JSON.parse(await cli("second", "task", "show")).task).toBe("shared");
    await expect(cli("first", "repo", "furnish", "../api")).rejects.toThrow();
    symlinkSync(seed, join(service.workspace("other"), "acme--web"));
    await expect(cli("other", "repo", "furnish", "web")).rejects.toThrow();
    await expect(cli("first", "repo", "furnish", "web")).rejects.toThrow("Registration failed");
    await cli("first", "repo", "furnish", "web");
    await cli("first", "repo", "furnish", "api", "feature");
    await cli("second", "repo", "furnish", "acme/api", "feature");
    console.log("Allocated KiB, before and after three clones", before, await size());
    writeFileSync(join(repo("second"), "draft"), "preserve");
    await cli("second", "repo", "furnish", "api");
    expect(readFileSync(join(repo("second"), "draft"), "utf8")).toBe("preserve");
    expect(await git("first", "remote")).toBe("spindle");
    const push = (id: string, ...args: string[]) => git(id, "push", "spindle", ...args);
    await commit("first", "one", "one");
    await commit("second", "two", "two");
    const prior = await git("second", "rev-parse", "HEAD");
    await push("first", "HEAD");
    expect(await git("second", "rev-parse", "HEAD")).toBe(prior);
    await expect(push("second", "+HEAD:feature")).rejects.toThrow();
    await git("second", "fetch", "spindle");
    await git("second", "rebase", "spindle/feature");
    await push("second", "HEAD");
    await git("first", "fetch", "spindle");
    await git("first", "merge", "--ff-only", "spindle/feature");
    await commit("first", "base", "ours");
    await commit("second", "base", "theirs");
    await push("first", "HEAD");
    await expect(push("second", "HEAD")).rejects.toThrow();
    await git("second", "fetch", "spindle");
    await expect(git("second", "rebase", "spindle/feature")).rejects.toThrow();
    writeFileSync(join(repo("second"), "base"), "resolved\n");
    await git("second", "add", "base");
    await git("second", "rebase", "--continue");
    await push("second", "HEAD");
    await expect(push("second", ":feature")).rejects.toThrow();
    await expect(push("second", "HEAD:refs/tags/bad")).rejects.toThrow();
    rows.push({ id: "late", task: "shared", title: "late", taskTitle: "demo", repos: [] });
    await service.start("late");
    await cli("late", "repo", "furnish", "api", "feature");
    expect(await git("late", "rev-parse", "HEAD")).toBe(await git("second", "rev-parse", "HEAD"));
    await cli("other", "repo", "furnish", "api");
    await expect(push("other", "HEAD:refs/heads/feature")).rejects.toThrow();
    expect(await git("other", "ls-remote", "spindle")).not.toContain("feature");
    expect(await setup("branch", "--format=%(refname)")).toBe("refs/heads/main");
  } finally {
    service.close();
    rmSync(home, { recursive: true, force: true });
  }
}, 60000);

test.skipIf(process.platform !== "darwin")(
  "socket permission failures give checkout guidance",
  async () => {
    const home = mkdtempSync("/tmp/spindle-deny-");
    const service = bridge(
      home,
      {
        thread: () => {
          throw Error("Unknown thread");
        },
        taskThreads: () => [],
        register: () => {},
      },
      () => {},
    );
    try {
      await service.start("restricted");
      const cwd = service.workspace("restricted");
      for (const tool of ["spindle", "git-remote-spindle"]) {
        const helper = tool === "git-remote-spindle";
        const child = run(
          "/usr/bin/sandbox-exec",
          [
            "-p",
            "(version 1)(allow default)(deny network-outbound)",
            process.execPath,
            join(cwd, ".spindle", tool),
            ...(helper ? ["spindle", "spindle::org/repo"] : ["task", "show"]),
          ],
          { cwd, timeout: 5000 },
        );
        child.child.stdin?.end(helper ? "connect git-upload-pack\n" : "");
        await expect(child).rejects.toThrow(/socket access denied .*Add repository/);
      }
    } finally {
      service.close();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

test("new thread preserves explicit clone intent and prefers a newly available managed copy", () => {
  const home = mkdtempSync("/tmp/spindle-plan-");
  const service = bridge(
    home,
    {
      thread: () => {
        throw Error("Unknown thread");
      },
      taskThreads: () => [],
      register: () => {},
    },
    () => {},
  );
  try {
    const remote = { github: "orbit/web" };
    expect(() => service.planRepositories(["orbit/web"])).toThrow("locally");
    expect(() => service.planRepositories([{ github: "../web" }])).toThrow();
    expect(service.planRepositories([remote, remote])).toEqual({
      repositories: ["orbit/web"],
      github: ["orbit/web"],
    });
    mkdirSync(join(home, "repositories/orbit/web.git"), { recursive: true });
    expect(service.planRepositories([remote, "orbit/web"])).toEqual({
      repositories: ["orbit/web"],
      github: [],
    });
    expect(() => service.planRepositories([{ github: "a--b/c" }, { github: "a/b--c" }])).toThrow(
      "conflict",
    );
  } finally {
    service.close();
    rmSync(home, { recursive: true, force: true });
  }
});
