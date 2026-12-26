#!/usr/bin/env node
// Installed only inside the disposable demo directory.
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const path = (name) => `${__dirname}/${name}`;
if (fs.existsSync(path("offline"))) process.exit(1);
const args = process.argv.slice(2);
const print = (value) => console.log(JSON.stringify(value));
const vars = Object.fromEntries(
  args
    .filter((v) => v.includes("="))
    .map((v) => [v.slice(0, v.indexOf("=")), v.slice(v.indexOf("=") + 1)]),
);
if (vars.query?.includes("mergeQueue(branch:")) {
  print({
    data: {
      node: {
        repository: {
          mergeQueue:
            fs.existsSync(path("queue")) || fs.existsSync(path("queue-" + vars.id.split("/").pop()))
              ? { id: "queue" }
              : null,
        },
      },
    },
  });
  process.exit();
}
if (vars.query?.includes("expectedHeadOid:$head")) {
  const source = path(vars.id.split("/")[1].split("-")[0] + ".json");
  const rows = JSON.parse(fs.readFileSync(source, "utf8"));
  const p = rows.find((p) => p.id === vars.id);
  const queued = vars.query.includes("enqueuePullRequest");
  fs.appendFileSync(
    path("writes"),
    JSON.stringify({ id: vars.id, head: vars.head, queued }) + "\n",
  );
  if (!p || p.headRefOid !== vars.head || p.state !== "OPEN" || p.mergeQueueEntry) process.exit(1);
  if (queued) p.mergeQueueEntry = { id: "queue-entry" };
  else p.state = "MERGED";
  fs.writeFileSync(source, JSON.stringify(rows));
  if (fs.existsSync(path("interrupt"))) {
    fs.writeFileSync(path("accepted"), "");
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);
  }
  print({ data: {} });
  process.exit();
}
if (vars.query?.includes("reopenPullRequest")) {
  const file = path(`${vars.id.split("/")[1].split("-")[0]}.json`);
  const rows = JSON.parse(fs.readFileSync(file, "utf8"));
  const pr = rows.find((x) => x.id === vars.id);
  if (pr?.state !== "CLOSED") process.exit(1);
  pr.state = "OPEN";
  fs.writeFileSync(file, JSON.stringify(rows));
  fs.appendFileSync(path("reopens"), `${vars.id}\n`);
  if (fs.existsSync(path("lost-response"))) process.exit(1);
  print({ data: { reopenPullRequest: { pullRequest: pr } } });
  process.exit(0);
}
if (vars.query?.startsWith("query{nodes(ids:")) {
  const ids = JSON.parse(vars.query.match(/ids:(\[.*?\])/)[1]);
  fs.appendFileSync(path("reads"), `${JSON.stringify(ids)}\n`);
  const page = (nodes) => ({ nodes, pageInfo: { hasNextPage: false, endCursor: null } });
  const nodes = ids.map((id) => {
    const [repo, number] = id.split("-");
    const source = path(`${repo.split("/")[1]}.json`);
    const data = fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, "utf8")) : [];
    let p = data.find((row) => row.id === id);
    if (!p && repo === "acme/web")
      p = {
        id,
        number: Number(number),
        state: number === "184" ? "MERGED" : "CLOSED",
        title: number === "184" ? "Add order filters" : "Try client-side export",
        headRefName: "orders/filters",
        headRefOid: "a".repeat(40),
        baseRefName: "main",
        mergeQueueEntry: null,
      };
    if (!p) return null;
    const active = fs.existsSync(path("events")) && p.state === "OPEN";
    const createdAt = "2026-12-24T09:40:00Z";
    const contexts = page(
      active
        ? [
            {
              id: "run918",
              name: "CSV integration",
              startedAt: createdAt,
              status: "COMPLETED",
              conclusion: fs.existsSync(path("passed")) ? "SUCCESS" : "FAILURE",
              detailsUrl: "https://github.com/acme/web/actions/runs/918",
            },
          ]
        : [],
    );
    const required =
      p.number === 99
        ? ["Reconcile CSV client", "Publish @acme/export@2.4.0", "Deploy production API"]
        : ["Contract tests"];
    if (p.eligibility)
      contexts.nodes = required.map((name, i) => ({
        name,
        id: id + i,
        status: "COMPLETED",
        startedAt: createdAt,
        conclusion: p.results?.[i] ?? (p.number === 99 && i > 0 ? "PENDING" : "SUCCESS"),
      }));
    const comments = page([
      {
        id: "C1",
        line: 86,
        bodyText: "Can we preserve leading zeros in order IDs?",
        createdAt,
        path: "export.ts",
        author: { login: "maya" },
        url: "https://github.com/acme/web/pull/192#discussion_r1",
      },
    ]);
    return {
      ...p,
      repository: { nameWithOwner: repo },
      commits: {
        nodes: [{ commit: { oid: p.headRefOid, statusCheckRollup: { id: "rollup", contexts } } }],
      },
      mergedAt: p.state === "MERGED" ? "2026-12-24T09:00:00Z" : null,
      mergeStateStatus: p.mergeStateStatus ?? "CLEAN",
      baseRef: {
        branchProtectionRule: {
          requiresStatusChecks: true,
          requiredStatusCheckContexts: required,
          requiresApprovingReviews: true,
          requiredApprovingReviewCount: 1,
        },
      },
      reviewDecision: "APPROVED",
      reviews: page(
        p.eligibility
          ? [
              {
                id: `${id}review`,
                author: { login: "maya" },
                createdAt,
                url: "",
                bodyText: "",
                state: "APPROVED",
                commit: { oid: p.reviewHead ?? p.headRefOid },
              },
            ]
          : [],
      ),
      reviewThreads: page(active ? [{ id: "T1", isResolved: false, comments }] : []),
    };
  });
  print({ data: { nodes } });
  process.exit();
}
const project = vars.name || vars.repository || args[3].split("/").pop();
if (!["api", "web"].includes(project)) process.exit(1);
const repo = `acme/${project}`;
if (args[3] !== "graphql") {
  print({ full_name: repo, id: project === "web" ? 42 : 43, default_branch: "main" });
  process.exit();
}
const file = path(`${project}.json`);
function pull(number, title, state, headRefName, headRefOid) {
  return {
    number,
    title,
    state,
    headRefName,
    headRefOid,
    baseRefName: "main",
    headRepository: { nameWithOwner: repo },
    id: `${repo}-${number}`,
    mergeQueueEntry: project === "api" ? { id: "queue" } : null,
  };
}
const list = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, "utf8"))
  : project === "api"
    ? []
    : [
        pull(184, "Add order filters", "MERGED", "orders/filters", "a".repeat(40)),
        pull(187, "Try client-side export", "CLOSED", "orders/browser", "b".repeat(40)),
      ];
if (vars.query.startsWith("mutation")) {
  const head = execFileSync(
    "git",
    ["--git-dir", path(`${project}.git`), "rev-parse", `refs/heads/${vars.branch}`],
    { encoding: "utf8" },
  ).trim();
  const item = pull(project === "api" ? 184 : 192, vars.title, "OPEN", vars.branch, head);
  if (fs.existsSync(path("advance-on-create"))) item.headRefOid = "c".repeat(40);
  list.push(item);
  fs.writeFileSync(file, JSON.stringify(list));
  fs.appendFileSync(path("creates"), `${repo}\n`);
  if (project === "api" && list.length === 1) process.exit(1);
  print({ data: { createPullRequest: { pullRequest: { ...item, repository: { id: project } } } } });
} else {
  const number = Number(vars.query.match(/number:(\d+)/)?.[1]);
  print({
    data: {
      repository: {
        id: fs.existsSync(path(`replaced-${project}`)) ? "new" : project,
        nameWithOwner: repo,
        pullRequest: list.find((p) => p.number === number),
        pullRequests: { nodes: list.filter((p) => p.headRefName === vars.branch) },
      },
    },
  });
}
