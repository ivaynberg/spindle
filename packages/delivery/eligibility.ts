import type { TaskPull } from "@spindle/conversation";
import type { Plan } from "./index";

export type Eligibility = { blockers: string[]; details: string[]; edits: boolean };

import { pausedBy } from "./recovery";

function inspect(p: TaskPull, upstream: TaskPull[], stale: boolean): Eligibility {
  const blockers: string[] = [],
    details: string[] = [];
  const edits = p.editHead === p.head;
  if (edits) blockers.push("Review downstream edits and explicitly request a push");
  if (p.expectedTarget && p.expectedTarget !== p.target)
    blockers.push(`Expected ${p.expectedTarget}, found ${p.target}`);
  for (const parent of upstream)
    if (parent.state !== "Merged") blockers.push(`Waiting for ${parent.repo} #${parent.number}`);
  const e = p.evidence;
  if (stale || !e || e.head !== p.head || e.target !== p.target || !p.checkedAt) {
    blockers.push("Refresh to verify this head and branch protections");
    return { blockers, details, edits };
  }
  if (e.mergeState !== "CLEAN")
    blockers.push(`GitHub merge status · ${e.mergeState.toLowerCase()}`);
  else details.push("GitHub merge status · clean");
  if (
    e.requiredReviews > e.approvals ||
    (e.requiredReviews && e.decision !== "APPROVED") ||
    (e.decision !== null && (e.decision !== "APPROVED" || !e.approvals))
  )
    blockers.push(
      e.decision === "CHANGES_REQUESTED" ? "Changes requested" : "Approval required on this head",
    );
  details.push(`Approvals on this head · ${e.approvals} received · ${e.requiredReviews} required`);
  checkResults(p, upstream, e.checks, blockers, details);
  return { blockers, details, edits };
}
export function eligibility(
  items: TaskPull[],
  plan: Plan | undefined,
  stale: (p: TaskPull) => boolean,
) {
  const byId = new Map(items.map((p) => [p.node, p]));
  const result: Record<string, Eligibility> = {};
  const paused = plan && pausedBy(plan);
  const approved =
    plan?.status === "ready" &&
    plan.approved === plan.revision &&
    plan.pulls.length === items.length &&
    plan.pulls.every((x) => {
      const p = byId.get(x.node);
      return p && p.head === x.head && p.target === x.target && p.state === x.state;
    });
  for (const p of items) {
    if (p.state !== "Open" || plan?.resolutions?.some((r) => r.node === p.node)) continue;
    const upstream =
      plan?.edges.flatMap(([a, b]) => {
        const parent = byId.get(plan.pulls[a].node);
        return parent && plan.pulls[b].node === p.node ? [parent] : [];
      }) ?? [];
    const status = inspect(p, upstream, stale(p));
    const closed = paused?.get(p.node);
    if (closed) status.blockers.unshift(`Paused · ${closed} closed without merge`);
    if ((items.length > 1 || plan?.automatic !== undefined) && !approved)
      status.blockers.unshift("Waiting for an approved delivery plan");
    result[p.node] = status;
  }
  return result;
}

function checkResults(
  p: TaskPull,
  upstream: TaskPull[],
  checks: string[],
  blockers: string[],
  details: string[],
) {
  for (const name of checks) {
    const matches = p.signals?.filter((s) => s.kind === "check" && s.label === name) ?? [];
    const failing = matches.find((s) => s.state !== "success");
    if (!matches.length || failing) blockers.push(`${name} · ${failing?.state ?? "pending"}`);
    else if (
      /^(Publish|Deploy) /i.test(name) &&
      upstream.some(
        (parent) =>
          !parent.mergedAt ||
          matches.some((s) => !(Date.parse(s.at) >= Date.parse(parent.mergedAt ?? ""))),
      )
    )
      blockers.push(`${name} · awaiting a result after upstream merges`);
    else details.push(`${name} passed`);
  }
}

// A merge ends review, but does not prove publication or deployment.
function mergedBlockers(p: TaskPull, upstream: TaskPull[]) {
  if (!p.checkedAt || !p.evidence || p.evidence.head !== p.head || p.evidence.target !== p.target)
    return ["Refresh to verify required checks"];
  const blockers: string[] = [];
  checkResults(p, upstream, p.evidence.checks, blockers, []);
  return blockers;
}

// The final merge retires the live plan. Its saved graph still identifies
// which upstream merges must precede publication and deployment checks.
export function remainingGates(
  items: TaskPull[],
  graph?: string,
  resolutions: NonNullable<Plan["resolutions"]> = [],
) {
  const [nodes, edges]: [string[], Plan["edges"]] = graph ? JSON.parse(graph) : [[], []];
  const byId = new Map(items.map((p) => [p.node, p]));
  const upstream = new Map<string, TaskPull[]>();
  for (const [a, b] of edges) {
    const parent = byId.get(nodes[a]);
    if (parent) {
      const parents = upstream.get(nodes[b]) ?? [];
      parents.push(parent);
      upstream.set(nodes[b], parents);
    }
  }
  return items.flatMap((pull) => {
    if (pull.state !== "Merged" || resolutions.some((r) => r.node === pull.node)) return [];
    const [reason] = mergedBlockers(pull, upstream.get(pull.node) ?? []);
    return reason ? [{ pull, reason }] : [];
  });
}
