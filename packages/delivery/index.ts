import type { TaskPull } from "@spindle/conversation";
import { z } from "zod";

import { type Resolution, redirect } from "./recovery";
export function members(items: TaskPull[]) {
  return items
    .map(({ node, repo, number, title, branch, target, head, state }) => ({
      node,
      repo,
      number,
      title,
      branch,
      target,
      head,
      state,
    }))
    .sort((a, b) => (a.node < b.node ? -1 : a.node > b.node ? 1 : 0));
}
const text = z.string().trim().min(1).max(1000);
const proposal = z
  .object({
    reason: text,
    question: text.optional(),
    edges: z.array(z.tuple([z.int(), z.int()])).max(4096),
  })
  .strict();
export const decision = z
  .object({
    task: z.uuid(),
    version: z.int().positive(),
    action: z.enum(["approve", "answer", "retry", "automatic", "manual", "approveAutomatic"]),
    answer: text.optional(),
  })
  .strict();
export type Decision = z.infer<typeof decision>;
type Pull = ReturnType<typeof members>[number];
export type Plan = {
  resolutions?: Resolution[];
  version: number;
  revision: number;
  approved?: number;
  automatic?: boolean;
  status: "checking" | "question" | "ready" | "failed" | "complete";
  pulls: Pull[];
  edges: [number, number][];
  graph?: string;
  savedOrder?: string;
  question?: string;
  answer?: string;
  entries: { by: string; text: string; at: number }[];
};
function record(p: Plan, text: string, by = "Spindle") {
  p.entries.push({ by, text, at: Date.now() });
}
export function observe(items: TaskPull[], old?: Plan): Plan | undefined {
  if (items.length < 2 && !old && items[0]?.state !== "Closed") return;
  const pulls = members(items);
  if (old && JSON.stringify(old.pulls) === JSON.stringify(pulls)) return old;
  const previous = new Map(old?.pulls.map((x) => [x.node, x]));
  const changed = pulls.filter((x) => JSON.stringify(x) !== JSON.stringify(previous.get(x.node)));
  const p: Plan = {
    resolutions: old?.resolutions,
    version: (old?.version ?? 0) + 1,
    revision: old?.revision ?? 0,
    approved: old?.approved,
    automatic: old?.automatic,
    graph: old?.graph,
    savedOrder: old?.savedOrder,
    edges: [],
    pulls,
    status: "checking",
    entries: old?.entries.slice() ?? [],
  };
  record(
    p,
    changed.map((x) => `${x.repo} #${x.number} · ${x.state} · ${x.head.slice(0, 8)}`).join(", "),
  );
  // A state-only closure cannot remove a previously reviewed dependency.
  if (
    old?.status === "ready" &&
    old.pulls.length === pulls.length &&
    pulls.every((x, i) => {
      const prior = old.pulls[i];
      return (
        JSON.stringify({ ...x, state: prior.state }) === JSON.stringify(prior) &&
        (x.state === prior.state || x.state === "Closed" || prior.state === "Closed")
      );
    })
  ) {
    p.status = "ready";
    p.edges = validate(pulls.length, old.edges);
  }
  if (
    p.status === "checking" &&
    pulls.length === 1 &&
    pulls[0].state === "Closed" &&
    !p.resolutions?.length
  )
    evaluate(p, { reason: "No other task prerequisites.", edges: [] });
  if (pulls.every((x) => x.state === "Merged" || p.resolutions?.some((r) => r.node === x.node))) {
    p.status = "complete";
    record(p, "All required pull requests merged.");
  }
  return p;
}
export function validate(size: number, edges: [number, number][]) {
  const incoming = Array<number>(size).fill(0);
  const next = Array.from({ length: size }, () => new Set<number>());
  for (const [from, to] of edges) {
    if (!next[from] || !next[to])
      throw Error("Missing prerequisite or dependent outside this task.");
    if (!next[from].has(to)) {
      next[from].add(to);
      incoming[to]++;
    }
  }
  const queue = incoming.flatMap((n, i) => (n ? [] : [i]));
  for (const id of queue) for (const to of next[id]) if (!--incoming[to]) queue.push(to);
  if (queue.length !== size) throw Error("Dependency cycle. Review the proposed order.");
  return next.flatMap((set, i) =>
    Array.from(set)
      .sort((a, b) => a - b)
      .map((j) => [i, j] as [number, number]),
  );
}
export function evaluate(p: Plan, value: unknown) {
  if (p.status !== "checking") throw Error("Review already finished.");
  p.version++;
  try {
    const result = proposal.parse(value);
    const edges = validate(p.pulls.length, result.edges);
    record(p, result.reason, "Delivery agent");
    if (result.question) {
      p.status = "question";
      p.question = result.question;
      record(p, result.question, "Delivery agent");
      return;
    }
    setOrder(p, validate(p.pulls.length, redirect(p, edges)));
  } catch (error) {
    p.status = "failed";
    record(
      p,
      error instanceof Error && !(error instanceof z.ZodError)
        ? error.message
        : "Delivery review unavailable. Retry to check the saved PRs.",
    );
  }
}
export function decide(p: Plan, d: Decision) {
  if (d.version !== p.version) throw Error("Delivery changed. Review the latest revision.");
  if (
    (d.action === "automatic" || d.action === "manual") &&
    Boolean(p.automatic) !== (d.action === "automatic") &&
    p.status !== "complete"
  ) {
    p.automatic = d.action === "automatic";
    delete p.approved;
    p.revision++;
    record(
      p,
      (p.automatic ? "Automatic merges" : "Confirm each merge") + " · Approval cleared",
      "You",
    );
  } else if (
    d.action === (p.automatic ? "approveAutomatic" : "approve") &&
    p.status === "ready" &&
    p.approved !== p.revision
  ) {
    p.approved = p.revision;
    record(
      p,
      `Approved revision ${p.revision}${p.automatic ? " for automatic merges" : ""}`,
      "You",
    );
  } else if (d.action === "answer" && p.status === "question" && d.answer) {
    p.answer = d.answer;
    record(p, d.answer, "You");
    p.status = "checking";
  } else if (d.action === "retry" && p.status === "failed") {
    p.status = "checking";
    record(p, "Retry delivery review", "You");
  } else throw Error("This action is no longer available.");
  p.version++;
}
export { type Eligibility, eligibility, remainingGates } from "./eligibility";

function setOrder(p: Plan, edges: Plan["edges"]) {
  const graph = JSON.stringify([p.pulls.map((x) => x.node), edges, ...(p.resolutions ?? [])]);
  const changed = p.graph !== graph;
  if (changed) p.revision++;
  p.graph = graph;
  p.edges = edges;
  p.status = "ready";
  const label = (i: number) => `${p.pulls[i].repo} #${p.pulls[i].number}`;
  p.savedOrder =
    edges.map(([a, b]) => `${label(b)} requires ${label(a)}`).join(", ") ||
    "Independent pull requests";
  record(
    p,
    changed
      ? `Revision ${p.revision} · ${p.savedOrder}`
      : `Order unchanged · Revision ${p.revision}`,
  );
}
export function proposeRecovery(current: Plan, resolution: Resolution) {
  const p = structuredClone(current);
  const source = p.pulls.find((x) => x.node === resolution.node);
  if (
    p.status !== "ready" ||
    source?.state !== "Closed" ||
    p.resolutions?.some((r) => r.node === source.node)
  )
    throw Error("Review the latest delivery plan before recovery.");
  const target = p.pulls.find((x) => x.node === resolution.replacement);
  if (
    resolution.replacement &&
    (target?.state !== "Open" || p.resolutions?.some((r) => r.node === target.node))
  )
    throw Error("Choose an open replacement in this task.");
  p.resolutions = [...(p.resolutions ?? []), resolution];
  record(
    p,
    (target ? `Replace with ${target.repo} #${target.number}` : "Abandon") +
      " · " +
      source.repo +
      " #" +
      source.number,
    "You",
  );
  setOrder(p, validate(p.pulls.length, redirect(p, p.edges)));
  return p;
}
