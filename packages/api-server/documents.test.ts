import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { openStore } from "@spindle/conversation-store";
import { bridge } from "@spindle/workspace-bridge";
import { expect, test } from "vitest";

const exec = promisify(execFile);
test("workspace CLI shares task documents independently of Git and recovers both kinds of draft", async () => {
  const home = mkdtempSync("/tmp/sp4c-");
  const db = join(home, "db");
  const store = openStore(db);
  const work = bridge(home, store, () => {});
  const first = store.begin("Invoice export");
  const second = store.begin("Rollback", undefined, "fixture", "local", first);
  const other = store.begin("Pricing");
  const task = store.thread(first).task;
  const drafts = ["Enable at 5%", "Disable on error"];
  const plan = "plan.md";
  const cli = (id: string, args: string[], input = "", cwd = work.workspace(id)) => {
    const result = exec(join(work.workspace(id), ".spindle/spindle"), ["docs", ...args], {
      cwd,
      timeout: 5000,
      maxBuffer: 2000000,
    });
    result.child.stdin?.end(input);
    return result;
  };
  const read = ["read", plan, "--version-out", "latest.version"];
  const create = ["write", plan, "--create", "--json"];
  const edit = (v: string) => ["write", plan, "--if-version", v, "--json"];
  const body = `${"CSV 🌿\r\n".repeat(9000)}no final newline`;
  try {
    for (const id of [first, second, other]) await work.start(id);
    expect((await cli(first, ["list"])).stdout).toBe("[]\n");
    const creates = await Promise.allSettled([cli(first, create, body), cli(second, create, body)]);
    expect(creates.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(creates.find((r) => r.status === "rejected")?.reason).toMatchObject({
      code: 1,
      stderr: expect.stringContaining("already exists"),
    });
    for (const id of [first, second]) {
      expect((await cli(id, read)).stdout).toBe(body);
      expect(readFileSync(join(work.workspace(id), "latest.version"), "utf8")).toBe("1\n");
    }
    const seed = join(home, "seed");
    const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" });
    git("init", "-qb", "main", seed);
    git(
      "-C",
      seed,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.test",
      "commit",
      "--allow-empty",
      "--no-gpg-sign",
      "-qm",
      "base",
    );
    git("clone", "-q", "--bare", seed, join(home, "repositories/atlas/api.git"));
    await work.command(first, ["repo", "furnish", "atlas/api"]);
    const checkout = join(work.workspace(first), "atlas--api");
    expect((await cli(first, ["read", plan], "", checkout)).stdout).toBe(body);
    const writers = [first, second];
    const writes = await Promise.allSettled(
      writers.map((id, i) => {
        const cwd = work.workspace(id);
        writeFileSync(join(cwd, "draft.md"), drafts[i]);
        return exec(
          "/bin/sh",
          ["-c", "exec .spindle/spindle docs write plan.md --if-version 1 --json < draft.md"],
          { cwd, timeout: 5000 },
        );
      }),
    );
    const loser = writes.findIndex((r) => r.status === "rejected");
    expect(writes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(writes[loser]).toMatchObject({
      reason: { code: 1, stdout: "", stderr: expect.stringContaining("expected 1, current 2") },
    });
    const id = writers[loser];
    expect(readFileSync(join(work.workspace(id), "draft.md"), "utf8")).toBe(drafts[loser]);
    expect((await cli(id, read)).stdout).toBe(drafts[1 - loser]);
    const version = readFileSync(join(work.workspace(id), "latest.version"), "utf8").trim();
    expect(version).toBe("2");
    await expect(cli(id, edit("1"), "piped")).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("Draft saved"),
    });
    const cwd = work.workspace(id);
    expect(
      readdirSync(cwd)
        .filter((f) => f.startsWith("spindle-draft-"))
        .map((f) => readFileSync(join(cwd, f), "utf8")),
    ).toContain("piped");
    expect(JSON.parse((await cli(id, edit(version), drafts.join("\n"))).stdout)).toEqual({
      name: plan,
      version: 3,
    });
    expect((await cli(other, ["list"])).stdout).toBe("[]\n");
    for (const args of [["read", plan], edit("3")])
      await expect(cli(other, args, "foreign")).rejects.toMatchObject({
        code: 1,
        stdout: "",
        stderr: expect.stringContaining("Document not found"),
      });
    await cli(other, create, "");
    expect((await cli(other, ["read", plan])).stdout).toBe("");
    for (const args of [
      edit("0"),
      edit("3.0"),
      [...edit("3"), "--create"],
      ["write", "../x", "--create"],
      ["write", plan],
    ])
      await expect(cli(first, args, "bad")).rejects.toMatchObject({ code: 1 });
    await expect(cli(first, edit("3"), "a\0b")).rejects.toThrow("UTF-8");
    expect((await cli(first, ["read", plan], "", checkout)).stdout).toBe(drafts.join("\n"));
    expect(git("-C", checkout, "status", "--porcelain")).toBe("");
  } finally {
    work.close();
    store.close();
  }
  const reopened = openStore(db);
  try {
    expect(reopened.documents.read(task, plan)).toEqual({ version: 3, body: drafts.join("\n") });
    reopened.purgeTask(task);
    expect(reopened.documents.list(task)).toEqual([]);
  } finally {
    reopened.close();
    rmSync(home, { recursive: true, force: true });
  }
}, 30000);

test("invalid mode fails before stdin and a closed output pipe leaves the version alone", async () => {
  const home = mkdtempSync("/tmp/sp4c-io-");
  const store = openStore(":memory:");
  const work = bridge(home, store, () => {});
  try {
    const id = store.begin("Release");
    await work.start(id);
    const cwd = work.workspace(id);
    const bin = join(cwd, ".spindle/spindle");
    const invalid = exec(bin, ["docs", "write", "plan.md"], { cwd, timeout: 3000 });
    await expect(invalid).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("--create or --if-version"),
    });
    store.documents.write(store.thread(id).task, "plan.md", "a".repeat(1000000));
    const token = join(cwd, "plan.version");
    writeFileSync(token, "previous");
    const broken = exec(bin, ["docs", "read", "plan.md", "--version-out", token], {
      cwd,
      timeout: 3000,
    });
    broken.child.stdout?.destroy();
    await expect(broken).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringMatching(/^Spindle: .*EPIPE/),
    });
    expect(readFileSync(token, "utf8")).toBe("previous");
    await expect(
      exec(bin, ["docs", "read", "plan.md", "--version-out", cwd], { cwd, maxBuffer: 2000000 }),
    ).rejects.toMatchObject({ code: 1 });
    store.documents.write(store.thread(id).task, "plan.md", "next", 1);
    expect(store.documents.pending(id)).toEqual([]);
  } finally {
    work.close();
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("only a successful CLI reader follows a task document across restart", async () => {
  const home = mkdtempSync("/tmp/sp4d-");
  const path = join(home, "db");
  let store = openStore(path);
  const work = bridge(home, store, () => {});
  const reader = store.begin("Check rollout");
  const sibling = (title: string) => store.begin(title, undefined, "fixture", "local", reader);
  const writer = sibling("Publish plan"),
    list = sibling("Audit files"),
    failed = sibling("Plan rollback"),
    other = store.begin("Other task");
  const task = store.thread(reader).task;
  const cli = (id: string, ...args: string[]) => {
    const cwd = work.workspace(id);
    const run = exec(join(cwd, ".spindle/spindle"), ["docs", ...args], { cwd, timeout: 3000 });
    run.child.stdin?.end("8%");
    return run;
  };
  try {
    for (const id of [reader, writer, list, failed, other]) await work.start(id);
    await expect(cli(failed, "read", "plan.md")).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("Document not found"),
    });
    store.documents.write(task, "plan.md", "5%");
    store.documents.write(store.thread(other).task, "plan.md", "different");
    await cli(other, "read", "plan.md");
    await cli(list, "list");
    expect((await cli(reader, "read", "plan.md")).stdout).toBe("5%");
    await cli(writer, "write", "plan.md", "--if-version", "1");
    for (const id of [writer, list, failed, other]) expect(store.documents.pending(id)).toEqual([]);
    await cli(failed, "read", "plan.md");
    await cli(writer, "read", "plan.md");
    await cli(writer, "write", "plan.md", "--if-version", "2");
    work.close();
    store.close();
    store = openStore(path);
    const docs = store.documents;
    expect(docs.pending(reader)).toEqual([{ name: "plan.md", previous: 1, version: 3 }]);
    expect(docs.pending(failed)).toEqual([{ name: "plan.md", previous: 2, version: 3 }]);
    expect(docs.pending(writer)).toEqual([]);
    store.purgeTask(task);
    expect(docs.pending(reader)).toEqual([]);
  } finally {
    work.close();
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});
