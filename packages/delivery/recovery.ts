import type { Plan } from "./index";

export type Resolution = { node: string; replacement?: string };
type Edge = [number, number];
// Apply decisions in approval order so a replacement can itself be recovered later.
export function redirect(p: Plan, edges: Edge[]) {
  const positions = new Map(p.pulls.map((x, i) => [x.node, i]));
  for (const { node, replacement } of p.resolutions ?? []) {
    const from = positions.get(node),
      to = replacement ? positions.get(replacement) : undefined;
    if (from === undefined || (replacement && to === undefined))
      throw Error("Missing recovery prerequisite.");
    edges = edges.flatMap(([a, b]): Edge[] => {
      if (a !== from && b !== from) return [[a, b]];
      if (to === undefined) return [];
      return [[a === from ? to : a, b === from ? to : b]];
    });
  }
  return edges;
}
export function pausedBy(p: Plan) {
  const paused = new Map<string, string>();
  const children = Array.from(p.pulls, () => [] as number[]);
  for (const [a, b] of p.edges) children[a].push(b);
  const queue = p.pulls.flatMap((x, i) =>
    x.state === "Closed" && !p.resolutions?.some((r) => r.node === x.node) ? [i] : [],
  );
  for (const i of queue) {
    const x = p.pulls[i];
    for (const j of children[i]) {
      const id = p.pulls[j].node;
      if (paused.has(id)) continue;
      paused.set(id, paused.get(x.node) ?? `${x.repo} #${x.number}`);
      queue.push(j);
    }
  }
  return paused;
}
