import type { PullHistory } from "@spindle/api-contracts";
import { fields, graphql, normalize, RateLimited } from "./pulls";

type Pull = PullHistory["items"][number];
type Event = NonNullable<Pull["signals"]>[number];
type Page<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string } };
type Comment = {
  id: string;
  url: string;
  createdAt: string;
  author: { login: string } | null;
  path: string;
  line?: number;
  bodyText: string;
};
type Review = Comment & { commit?: { oid: string } | null; state: string; bodyText: string };
type Thread = { id: string; isResolved: boolean; comments: Page<Comment> };
type Context = {
  id: string;
  name?: string;
  context: string;
  state: string;
  status: string;
  conclusion: string;
  detailsUrl: string;
  targetUrl: string;
  startedAt: string;
  createdAt: string;
};
type Result = Parameters<typeof normalize>[1] & {
  mergedAt?: string;
  mergeStateStatus: string;
  reviewDecision: string | null;
  baseRef?: {
    branchProtectionRule: {
      requiredStatusCheckContexts: string[] | null;
      requiredApprovingReviewCount: number | null;
      requiresApprovingReviews: boolean;
      requiresStatusChecks: boolean;
    } | null;
  } | null;
  repository: { nameWithOwner: string };
  commits: {
    nodes: {
      commit: { oid: string; statusCheckRollup: null | { id: string; contexts: Page<Context> } };
    }[];
  };
  reviews: Page<Review>;
  reviewThreads: Page<Thread>;
};
const contextFields =
  "... on CheckRun { id name status conclusion detailsUrl startedAt } ... on StatusContext { id context state targetUrl createdAt }";
const commentFields = "id url createdAt author{login} path line bodyText";
const reviewFields = "id url createdAt author{login} state bodyText commit{oid}";
const page = (selection: string) => `{pageInfo{hasNextPage endCursor} nodes{${selection}}}`;
const threadFields = `id isResolved comments(first:20)${page(commentFields)}`;
const selection = `${fields} repository{nameWithOwner} mergedAt mergeStateStatus reviewDecision
baseRef{branchProtectionRule{requiresStatusChecks requiredStatusCheckContexts requiresApprovingReviews requiredApprovingReviewCount}}
commits(last:1){nodes{commit{oid statusCheckRollup{id contexts(first:50)${page(contextFields)}}}}}
reviews(first:30)${page(reviewFields)}
reviewThreads(first:20)${page(threadFields)}`;

// Follow connections only when a PR exceeds the initial batch window.
async function collect<T>(first: Page<T>, id: string, type: string, key: string, fragment: string) {
  const rows = [...first.nodes];
  let info = first.pageInfo;
  while (info.hasNextPage) {
    const query = `query($id:ID!,$after:String!){node(id:$id){... on ${type}{${key}(first:50,after:$after)${page(fragment)}}}}`;
    const { node } = await graphql(query, { id, after: info.endCursor });
    const next: Page<T> = node[key];
    if (!info.endCursor || next.pageInfo.endCursor === info.endCursor)
      throw Error("Invalid GitHub cursor");
    rows.push(...next.nodes);
    info = next.pageInfo;
  }
  return rows;
}
function check(c: Context): Event {
  const state =
    c.name !== undefined
      ? c.status === "COMPLETED"
        ? (c.conclusion ?? "UNKNOWN")
        : "PENDING"
      : c.state;
  return {
    kind: "check",
    id: c.id,
    label: c.name ?? c.context,
    url: c.detailsUrl || c.targetUrl || "",
    at: c.startedAt || c.createdAt,
    state: ["FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE"].includes(state)
      ? "failed"
      : ["PENDING", "EXPECTED"].includes(state)
        ? "pending"
        : state.toLowerCase(),
  };
}
function excerpt(body: string) {
  const text = body.trim().replace(/\s+/g, " ");
  return text.length > 180 ? `${text.slice(0, 179)}…` : text;
}
async function snapshot(p: Result): Promise<Pull> {
  const pull = normalize(p.repository.nameWithOwner.toLowerCase(), p);
  const commit = p.commits.nodes[0].commit;
  if (commit.oid !== pull.head) throw Error("PR head changed");
  const signals: Event[] = [];
  const rollup = commit.statusCheckRollup;
  if (rollup)
    for (const c of await collect(
      rollup.contexts,
      rollup.id,
      "StatusCheckRollup",
      "contexts",
      contextFields,
    ))
      signals.push(check(c));
  const approvals = new Set<string>();
  for (const r of await collect(p.reviews, p.id, "PullRequest", "reviews", reviewFields)) {
    if (r.state === "PENDING") continue;
    if (r.author && r.commit?.oid === pull.head && r.state === "APPROVED")
      approvals.add(r.author.login);
    signals.push({
      kind: "review",
      id: r.id,
      state: r.state,
      at: r.createdAt,
      url: r.url,
      label: r.author?.login ?? "Reviewer",
    });
    if (r.bodyText.trim())
      signals.push({
        kind: "comment",
        id: r.id,
        state: "open",
        excerpt: excerpt(r.bodyText),
        at: r.createdAt,
        url: r.url,
        label: r.author?.login ?? "Reviewer",
      });
  }
  for (const t of await collect(
    p.reviewThreads,
    p.id,
    "PullRequest",
    "reviewThreads",
    threadFields,
  )) {
    for (const c of await collect(
      t.comments,
      t.id,
      "PullRequestReviewThread",
      "comments",
      commentFields,
    )) {
      signals.push({
        kind: "comment",
        id: c.id,
        state: t.isResolved ? "resolved" : "open",
        at: c.createdAt,
        url: c.url,
        label: `${c.author?.login ?? "Reviewer"} · ${c.path}${c.line ? `:${c.line}` : ""}`,
        excerpt: excerpt(c.bodyText),
      });
    }
  }
  const rule = p.baseRef?.branchProtectionRule;
  const evidence =
    rule !== undefined &&
    p.mergeStateStatus &&
    p.reviewDecision !== undefined &&
    (!rule?.requiresStatusChecks || rule.requiredStatusCheckContexts) &&
    (!rule?.requiresApprovingReviews || rule.requiredApprovingReviewCount != null)
      ? {
          head: commit.oid,
          target: pull.target,
          mergeState: p.mergeStateStatus,
          decision: p.reviewDecision,
          approvals: approvals.size,
          requiredReviews: rule?.requiresApprovingReviews
            ? (rule.requiredApprovingReviewCount ?? 0)
            : 0,
          checks: rule?.requiresStatusChecks ? (rule.requiredStatusCheckContexts ?? []) : [],
        }
      : undefined;
  return { ...pull, mergedAt: p.mergedAt, evidence, signals, checkedAt: Date.now() };
}
export async function readSignals(ids: string[]) {
  const { nodes } = await graphql(
    `query{nodes(ids:${JSON.stringify(ids)}){... on PullRequest{${selection}}}}`,
    {},
    true,
  );
  const result = new Map<string, Pull>();
  for (const node of nodes as (Result | null)[]) {
    if (!node) continue;
    try {
      result.set(node.id, await snapshot(node));
    } catch (error) {
      if (error instanceof RateLimited) throw error;
      /* A stale head or incomplete connection must not replace the last saved snapshot. */
    }
  }
  return result;
}
