import { expect, test } from "vitest";
import { decide, eligibility, evaluate, observe, proposeRecovery, validate } from "./index";

const pulls = [1, 2, 3, 4].map((number) => ({
  number,
  node: `node${number}`,
  repo: "org/repo",
  head: "a",
  title: "PR",
  target: "main",
  branch: "b",
  state: "Open" as const,
}));
function plan(...args: Parameters<typeof observe>) {
  const p = observe(...args);
  if (!p) throw Error("Expected plan");
  return p;
}
const diamond = {
  reason: "schema before clients",
  edges: [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 3],
  ],
};
test("approval covers exactly one graph, even when the order later returns", () => {
  expect(observe(pulls.slice(0, 1))).toBeUndefined();
  const p = plan(pulls);
  evaluate(p, diamond);
  const approval = { task: "task", version: p.version, action: "approve" as const };
  decide(p, approval);
  expect(p.approved).toBe(1);
  expect(observe(pulls.toReversed(), p)).toBe(p);
  const next = plan(
    pulls.map((x) => ({ ...x, head: "b" })),
    p,
  );
  expect(() => decide(next, { ...approval, version: next.version })).toThrow();
  evaluate(next, { ...diamond, edges: diamond.edges.toReversed() });
  expect(next.revision).toBe(next.approved);
  const changed = plan(pulls, next);
  evaluate(changed, {
    ...diamond,
    edges: [
      [0, 1],
      [1, 2],
      [1, 3],
      [2, 3],
    ],
  });
  expect(changed.approved).not.toBe(changed.revision);
  expect(() => decide(changed, approval)).toThrow();
  const returned = plan(
    pulls.map((x) => ({ ...x, head: "d" })),
    changed,
  );
  evaluate(returned, diamond);
  expect(returned.revision).toBe(3);
  expect(returned.approved).toBe(1);
});
test("cycles, missing prerequisites, and invalid responses fail closed", () => {
  expect(() => validate(2, [[0, 0]])).toThrow(/cycle/);
  for (const edge of [
    [3, 0],
    [-1, 0],
    [0, 4],
  ]) {
    const p = plan(pulls);
    evaluate(p, { ...diamond, edges: [...diamond.edges, edge] });
    expect(p.status).toBe("failed");
    expect(() => decide(p, { task: "t", version: p.version, action: "approve" })).toThrow();
    decide(p, { task: "t", version: p.version, action: "retry" });
    evaluate(p, diamond);
    expect(p.status).toBe("ready");
  }
});
test("adding an earlier node logs only the new PR", () => {
  const before = plan(pulls);
  const after = plan([...pulls, { ...pulls[0], node: "a", number: 99 }], before);
  expect(after.entries.at(-1)?.text).toBe("org/repo #99 · Open · a");
});

test("closed prerequisites pause descendants and redirected edges survive review", () => {
  const rows = [...pulls, { ...pulls[0], node: "node5", number: 5 }];
  const p = plan(rows);
  const graph = {
    reason: "chain",
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  };
  evaluate(p, graph);
  decide(p, { task: "task", version: p.version, action: "approve" });
  const closed = rows.map((x) => (x.number === 2 ? { ...x, state: "Closed" as const } : x));
  const current = plan(closed, p);
  expect(eligibility(closed, current, () => false).node4.blockers[0]).toMatch(/Paused/);
  expect(() => proposeRecovery(current, { node: "node2", replacement: "node4" })).toThrow(/cycle/);
  expect(() => proposeRecovery(current, { node: "node2", replacement: "missing" })).toThrow(/open/);
  const next = proposeRecovery(current, { node: "node2", replacement: "node5" });
  expect(current.approved).toBe(current.revision);
  expect(next.approved).not.toBe(next.revision);
  expect(next.edges).toEqual([
    [0, 4],
    [2, 3],
    [4, 2],
  ]);
  decide(next, { task: "task", version: next.version, action: "approve" });
  const refreshed = plan(
    closed.map((x) => ({ ...x, head: "c" })),
    next,
  );
  evaluate(refreshed, graph);
  expect(refreshed.edges).toEqual(next.edges);
  expect(refreshed.revision).toBe(next.revision);
});

test("policy changes revoke approval, even after switching back", () => {
  const p = plan(pulls);
  evaluate(p, diamond);
  const act = (action: Parameters<typeof decide>[1]["action"]) =>
    decide(p, { task: "task", version: p.version, action });
  act("approve");
  act("automatic");
  expect(p.approved).toBeUndefined();
  expect(() => act("approve")).toThrow();
  act("approveAutomatic");
  const old = p.version;
  act("manual");
  expect(p.approved).toBeUndefined();
  act("automatic");
  expect(() => decide(p, { task: "task", version: old, action: "approveAutomatic" })).toThrow();
  expect(p.approved).toBeUndefined();
});
