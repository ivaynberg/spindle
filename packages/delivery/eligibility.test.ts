import type { TaskPull } from "@spindle/conversation";
import { expect, test } from "vitest";
import { eligibility, evaluate, observe, remainingGates } from "./index";

const check = {
  kind: "check" as const,
  label: "Deploy API",
  state: "success",
  at: "2026-05-03",
  id: "1",
  url: "",
};
const evidence = {
  head: "new",
  target: "main",
  checks: [check.label],
  approvals: 1,
  requiredReviews: 1,
  decision: "APPROVED",
  mergeState: "CLEAN",
};
const pr: TaskPull = {
  head: "new",
  node: "b",
  repo: "org/web",
  branch: "csv",
  number: 2,
  state: "Open",
  title: "csv",
  target: "main",
  expectedTarget: "main",
  checkedAt: 1,
  signals: [check],
  evidence,
};
test("require complete evidence for current head, target, protections and review", () => {
  const assess = (changes: Partial<TaskPull>) =>
    eligibility([{ ...pr, ...changes }], undefined, () => false).b.blockers;
  expect(assess({})).toEqual([]);
  for (const patch of [
    { head: "old" },
    { target: "dev" },
    { expectedTarget: "dev" },
    { evidence: undefined },
    { signals: [] },
    { editHead: "new" },
    ...[{ mergeState: "UNKNOWN" }, { decision: "CHANGES_REQUESTED" }, { approvals: 0 }].map(
      (x) => ({ evidence: { ...evidence, ...x } }),
    ),
  ])
    expect(assess(patch)).not.toEqual([]);
  expect(eligibility([pr], undefined, () => true).b.blockers).not.toEqual([]);
});
test("external success must follow upstream merge and approval must match", () => {
  const parent: TaskPull = { ...pr, node: "a", number: 1, state: "Merged", mergedAt: "2026-05-04" };
  const items = [parent, pr];
  const plan = observe(items);
  if (!plan) throw Error();
  evaluate(plan, { reason: "API first", edges: [[0, 1]] });
  const blockers = () => eligibility(items, plan, () => false).b.blockers;
  expect(blockers()).toHaveLength(2);
  plan.approved = plan.revision;
  expect(blockers()).toEqual(["Deploy API · awaiting a result after upstream merges"]);
  parent.mergedAt = "2026-05-01";
  expect(blockers()).toEqual([]);
  parent.head = "changed";
  expect(blockers()).not.toEqual([]);
});

test("a merged dependent still requires deployment after its upstream merge", () => {
  const parent: TaskPull = {
    ...pr,
    node: "a",
    number: 1,
    state: "Merged",
    mergedAt: "2026-05-04",
    evidence: { ...evidence, checks: [] },
  };
  const dependent: TaskPull = { ...pr, state: "Merged" };
  const graph = JSON.stringify([["a", "b"], [[0, 1]]]);
  expect(remainingGates([dependent, parent], graph)[0].reason).toContain("after upstream merges");
  expect(remainingGates([dependent, parent], graph, [{ node: "b" }])).toEqual([]);
  expect(
    remainingGates([{ ...dependent, signals: [{ ...check, at: "2026-05-05" }] }, parent], graph),
  ).toEqual([]);
});
