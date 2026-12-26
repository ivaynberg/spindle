import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { openStore } from "@spindle/conversation-store";
import { bridge } from "@spindle/workspace-bridge";
import { expect, test } from "vitest";
import { referenceService } from "./references";

test("resolve qualified files and grant only the selected sibling for this turn", async () => {
  const home = mkdtempSync("/tmp/sp4l-");
  const store = openStore(":memory:");
  const work = bridge(home, store, () => {});
  const id = store.begin("Checkout");
  const sibling = store.begin("Audit", undefined, "fixture", "local", id);
  const other = store.begin("Private");
  const refs = referenceService(store, work.checkout);
  try {
    await work.start(id);
    const cli = (target: string) =>
      promisify(execFile)(join(work.workspace(id), ".spindle/spindle"), [
        "thread",
        "read",
        target,
        "--json",
      ]);
    await expect(cli(sibling)).rejects.toThrow("unavailable");
    store.append(sibling, { kind: "delta", text: "Use stable keys." });
    store.append(sibling, { kind: "tool", name: "private", result: "tool secret" });
    for (const t of [id, sibling, other]) store.append(t, { kind: "done", summary: "OK" });
    store.documents.write(store.thread(id).task, "Plan", "Only our plan");
    store.documents.write(store.thread(other).task, "Plan", "Foreign plan");
    for (const repo of ["org/api", "org/web"]) {
      store.register(id, repo, "main", "base");
      const dir = join(work.workspace(id), repo.replace("/", "--"));
      mkdirSync(dir);
      writeFileSync(join(dir, "retry.ts"), "");
      symlinkSync(home, join(dir, "escape"));
    }
    const found = await refs.search(id, "");
    expect(found).toHaveLength(4);
    expect(found.map((r) => r.label)).toEqual(
      expect.arrayContaining(["org/api/retry.ts", "org/web/retry.ts", "Plan · v1"]),
    );
    for (const target of [id, other, "missing"])
      expect(() => refs.resolve(id, [{ kind: "thread", id: target }])).toThrow("unavailable");
    for (const path of ["../retry.ts", "escape/anything", ".git/config", "/etc/passwd"])
      expect(() => refs.resolve(id, [{ kind: "file", repo: "org/api", path }])).toThrow(
        "unavailable",
      );
    const resolved = refs.resolve(
      id,
      found.map((r) => r.reference),
    );
    expect(JSON.stringify(resolved)).toContain("Only our plan");
    expect(JSON.stringify(resolved)).toContain("Use stable keys");
    expect(JSON.stringify(resolved)).not.toMatch(/Foreign plan|tool secret/);
    store.begin("Compare", id, undefined, undefined, undefined, undefined, undefined, [], [], [], {
      source: "user",
      references: resolved,
    });
    expect(JSON.parse((await cli(sibling)).stdout)).toMatchObject({ reply: "Use stable keys." });
    await expect(cli(other)).rejects.toThrow("unavailable");
    store.append(id, { kind: "done", summary: "OK" });
    await expect(cli(sibling)).rejects.toThrow("unavailable");
    store.begin("Next", id);
    await expect(cli(sibling)).rejects.toThrow("unavailable");
  } finally {
    work.close();
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("pull references and unknown creations survive restart with task isolation", async () => {
  const home = mkdtempSync("/tmp/sp5c-");
  const path = join(home, "store.sqlite");
  let store = openStore(path);
  try {
    const id = store.begin("Orders");
    const sibling = store.begin("Audit", undefined, "fixture", "local", id);
    const other = store.begin("Private");
    const { task } = store.thread(id);
    const pull = {
      repo: "acme/web",
      branch: "orders",
      head: "a".repeat(40),
      target: "main",
      number: 184,
      node: "one",
      title: "Export",
      state: "Merged" as const,
    };
    store.pulls.save(task, pull);
    store.pulls.save(task, { ...pull, repo: "acme/api", node: "two" });
    store.pulls.reserve(task, { ...pull, branch: "next", parent: 184, repository: "R_web" });
    store.close();
    store = openStore(path);
    const refs = referenceService(store, () => "/unused");
    const results = await refs.search(sibling, "#184");
    expect(results).toHaveLength(2);
    expect(refs.resolve(sibling, [results[0].reference])[0].detail).toContain("acme/api/pull/184");
    expect(await refs.search(other, "#184")).toEqual([]);
    expect(() => refs.resolve(other, [results[0].reference])).toThrow("unavailable");
    expect(store.pulls.pending(task)[0].parent).toBe(184);
    expect(() => store.pulls.save(task, { ...pull, node: "replacement" })).toThrow("identity");
    store.purgeTask(task);
    expect(store.pulls.pending(task)).toEqual([]);
    expect(store.pulls.list(task)).toEqual([]);
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});
