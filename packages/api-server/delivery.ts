import { reviewOrder } from "@spindle/automatic-titles";
import type { openStore } from "@spindle/conversation-store";
import type { Plan } from "@spindle/delivery";

function fixture(p: Plan) {
  const edges: number[][] = [];
  for (const [i, x] of p.pulls.entries()) {
    const dependencies =
      x.title.includes("await API?") && p.answer && /^no\b/i.test(p.answer)
        ? "#82"
        : x.title.match(/requires (.+)/i)?.[1];
    for (const match of dependencies?.matchAll(/#(\d+)/g) ?? []) {
      const matches = p.pulls.flatMap((y, j) => (y.number === Number(match[1]) ? [j] : []));
      edges.push([matches.length === 1 ? matches[0] : -1, i]);
    }
    if (x.title.includes("await API?")) {
      if (!p.answer || !/^(yes|no)\b/i.test(p.answer))
        return {
          edges,
          reason: "The feature flag is configured externally.",
          question: "Can the web change ship before the API? Answer yes or no.",
        };
    }
  }
  return {
    edges,
    reason: edges.length
      ? "Simulated review of prerequisites in PR titles and task answers."
      : "Simulated review found no ordering requirements.",
  };
}
export function startDelivery(
  store: ReturnType<typeof openStore>,
  notify: () => void,
  signal: AbortSignal,
  drain: () => void,
  review = reviewOrder,
) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  async function run(task: string) {
    timers.delete(task);
    const p = store.delivery.get(task);
    if (p?.status !== "checking" || signal.aborted) return;
    const agent = store.taskThreads(task).at(-1)?.agent;
    if (!agent) return;
    const release = store.scheduling.reserveReview(agent);
    if (!release) {
      schedule(task);
      return;
    }
    function trusted() {
      const owners = store.trust().orgs;
      return p?.pulls.every((x) => owners.includes(x.repo.split("/")[0]));
    }
    let result: unknown;
    try {
      if (trusted())
        result =
          agent === "fixture"
            ? fixture(p)
            : await review(
                agent,
                JSON.stringify({ pulls: p.pulls, history: p.entries.slice(-16) }),
                signal,
                store.environment,
              );
    } catch {
      result = undefined;
    } finally {
      release();
    }
    if (signal.aborted) return;
    drain();
    if (store.delivery.result(task, p.version, trusted() ? result : undefined)) notify();
  }
  function schedule(task: string) {
    clearTimeout(timers.get(task));
    timers.set(
      task,
      setTimeout(() => void run(task), 750),
    );
  }
  store.delivery.listen(schedule, store.pulls.list);
  signal.addEventListener(
    "abort",
    () => {
      for (const timer of timers.values()) clearTimeout(timer);
    },
    { once: true },
  );
}
