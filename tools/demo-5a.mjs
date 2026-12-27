// Run with node --import tsx tools/demo-5a.mjs [port]. No external remotes or providers.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@spindle/api-server";
import { openStore } from "@spindle/conversation-store";

const home = mkdtempSync("/tmp/spindle-demo-");
const db = join(home, "spindle.sqlite");
const store = openStore(db, "acme");
const id = store.begin("Export orders as CSV");
store.append(id, { kind: "done", summary: "Sample thread" });
const task = store.thread(id).task;
const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
const git = (cwd, ...args) =>
  execFileSync(real, args, {
    cwd,
    encoding: "utf8",
    env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  }).trim();
mkdirSync(join(home, "repositories/acme"), { recursive: true });
for (const project of ["web", "api"]) {
  const source = join(home, project);
  mkdirSync(source);
  git(source, "init", "-qb", "main");
  function commit(title) {
    git(source, "add", ".");
    git(
      source,
      "-c",
      "user.name=Demo",
      "-c",
      "user.email=demo@example.com",
      "commit",
      "-qm",
      title,
    );
    return git(source, "rev-parse", "HEAD");
  }
  writeFileSync(join(source, "README.md"), "# Orders\n");
  const base = commit("Initial");
  git(source, "clone", "--bare", "-q", ".", join(home, `${project}.git`));
  git(source, "checkout", "-qb", "orders/csv");
  writeFileSync(
    join(source, `${project}.ts`),
    "export function download(orders: Order[]) {\n  return exportCsv(orders)\n}\n",
  );
  writeFileSync(join(source, `${project}.test.ts`), 'expect(download([])).toBe("")\n');
  const first = commit("Export orders");
  writeFileSync(
    join(source, `${project}.ts`),
    "export function download(orders: Order[]) {\n  return exportCsv(orders, { header: true })\n}\n",
  );
  const second = commit("Add headers");
  writeFileSync(join(source, "headers.md"), "Header row included.\n");
  writeFileSync(join(home, `latest-${project}`), commit("Document headers"));
  const bare = join(home, "repositories/acme", `${project}.git`);
  git(source, "clone", "-q", "--bare", ".", bare);
  git(bare, "symbolic-ref", "HEAD", "refs/heads/main");
  git(bare, "update-ref", `refs/namespaces/${task}/refs/heads/orders/csv`, first);
  writeFileSync(join(home, `advance-${project}`), second);
  store.register(id, `acme/${project}`, "orders/csv", base);
  const checkout = join(home, "w", id.replaceAll("-", "").slice(0, 20), `acme--${project}`);
  git(source, "clone", "-q", bare, checkout);
  git(checkout, "remote", "remove", "origin");
  git(checkout, "checkout", "-qB", "orders/csv", first);
}
if (process.argv.includes("--pulls")) {
  const sibling = store.begin("Check CSV compatibility", undefined, "fixture", "local", id);
  store.append(sibling, { kind: "done", summary: "Sample sibling" });
  store.pulls.save(task, {
    repo: "acme/web",
    number: 184,
    node: "acme/web-184",
    title: "Add order filters",
    state: "Merged",
    branch: "orders/filters",
    target: "main",
    head: "a".repeat(40),
  });
}
if (process.argv.includes("--delivery")) {
  if (process.argv.includes("--pulls")) store.rename(id, "Order exports", true);
  else store.applyTitle(id, "Export filtered orders as CSV");
  for (const t of store.taskThreads(task)) if (t.id !== id) store.mark(t.id, true);
  const local = store.begin("Update setup notes");
  store.append(local, { kind: "done", summary: "Local notes" });
  store.mark(local, true);
  for (const [project, number, title] of [
    ["web", 418, "Export filtered orders"],
    ["api", 219, "Stream order rows"],
  ]) {
    const repo = `acme/${project}`;
    const node = `${repo}-${number}`;
    const head = "b".repeat(40);
    store.pulls.save(task, {
      repo,
      number,
      title,
      state: project === "api" ? "Queued" : "Open",
      node,
      head,
      branch: "orders/csv",
      target: "main",
    });
    const pulls = [
      {
        number,
        title,
        id: node,
        state: "OPEN",
        headRefName: "orders/csv",
        headRefOid: head,
        baseRefName: "main",
        headRepository: { nameWithOwner: repo },
        mergeQueueEntry: project === "api" ? { id: "queue" } : null,
      },
    ];
    if (project === "web")
      pulls.push({
        ...pulls[0],
        number: 184,
        id: "acme/web-184",
        title: "Add order filters",
        state: "MERGED",
      });
    writeFileSync(join(home, `${project}.json`), JSON.stringify(pulls));
  }
}
if (process.argv.includes("--events")) {
  const item = {
    repo: "acme/web",
    number: 192,
    node: "acme/web-192",
    title: "Export filtered orders",
    state: "Open",
    branch: "orders/csv",
    target: "main",
    head: "c".repeat(40),
  };
  store.pulls.save(task, item);
  writeFileSync(
    join(home, "web.json"),
    JSON.stringify(
      [
        item,
        { ...item, number: 184, title: "Add order filters", head: "a".repeat(40), state: "Merged" },
      ].map((p) => ({
        id: `${p.repo}-${p.number}`,
        title: p.title,
        number: p.number,
        state: p.state.toUpperCase(),
        headRefName: p.branch,
        headRefOid: p.head,
        baseRefName: p.target,
        mergeQueueEntry: null,
        headRepository: { nameWithOwner: p.repo },
      })),
    ),
  );
  writeFileSync(join(home, "events"), "");
}
if (process.argv.includes("--plan")) {
  store.rename(id, "Order history", true);
  store.mark(id, true);
  for (const [number, project, title] of [
    [41, "api", "Order schema"],
    ...(process.argv.includes("--recovery")
      ? [[83, "api", "Replacement stream · requires #41"]]
      : []),
    [82, "api", "Stream CSV · requires #41"],
    [96, "web", "Export menu · requires #41"],
    [99, "web", "Enable export · requires #82 #96"],
  ]) {
    store.pulls.save(task, {
      number,
      repo: `acme/${project}`,
      node: `acme/${project}-${number}`,
      title: process.argv.includes("--question") && number === 96 ? `${title} · await API?` : title,
      state: "Open",
      branch:
        process.argv.includes("--eligibility") && number === 99 ? "orders/csv" : `pr-${number}`,
      target: "main",
      head: "a".repeat(40),
    });
  }
  for (const project of ["api", "web"]) {
    const values = store.pulls
      .list(task)
      .filter((p) => p.repo === `acme/${project}`)
      .map((p) => ({
        id: p.node,
        number: p.number,
        title: p.title,
        state: process.argv.includes("--eligibility") && p.number === 41 ? "MERGED" : "OPEN",
        eligibility: process.argv.includes("--eligibility"),
        headRefName: p.branch,
        headRefOid: p.head,
        baseRefName: p.target,
        mergeQueueEntry: null,
        headRepository: { nameWithOwner: p.repo },
      }));
    writeFileSync(join(home, `${project}.json`), JSON.stringify(values));
  }
}
store.close();
writeFileSync(
  join(home, "gh"),
  process.argv.includes("--pulls") ||
    process.argv.includes("--plan") ||
    process.argv.includes("--delivery")
    ? readFileSync(join(import.meta.dirname, "gh-5c.cjs"))
    : `#!/bin/sh
test ! -f "${home}/offline" || exit 1
case "$4" in
 repos/acme/web) echo '{"full_name":"acme/web","id":42,"default_branch":"main"}';;
 repos/acme/api) echo '{"full_name":"acme/api","id":43,"default_branch":"main"}';;
 *) exit 1;;
esac
`,
  { mode: 0o700 },
);
writeFileSync(
  join(home, "git"),
  `#!/usr/bin/env node
const fs=require('node:fs'),child=require('node:child_process')
const args=process.argv.slice(2).map(value=>value.replace('https://github.com/acme/',__dirname+'/'))
const push=args.includes('push')
if(push)fs.appendFileSync(__dirname+'/pushes','push\\n')
const run=child.spawnSync(${JSON.stringify(real)},args,{stdio:'inherit',env:{...process.env,GIT_ALLOW_PROTOCOL:'file'}})
process.exit(push&&fs.existsSync(__dirname+'/lose')?1:run.status??1)
`,
  { mode: 0o700 },
);
process.env.PATH = `${home}:${process.env.PATH}`;
const stop = serve(
  db,
  join(import.meta.dirname, "../apps/web/dist"),
  Number(process.argv[2] || 14610),
  (url) => console.log(JSON.stringify({ url, id, home, task })),
);
process.once("SIGTERM", () => {
  stop();
  rmSync(home, { recursive: true, force: true });
});
