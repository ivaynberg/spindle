import type { PullHistory } from "@spindle/api-contracts";
import type { openStore } from "@spindle/conversation-store";
import { RateLimited, readSignals } from "@spindle/github-push";

type Pull = PullHistory["items"][number];
type Target = { task: string; pull: Pull };
export function interval(seconds: number, pull: Pull) {
  if (seconds !== -1) return seconds * 1000;
  return pull.state === "Queued" || pull.signals?.some((e) => e.state === "pending")
    ? 30000
    : 120000;
}
export function monitor(
  store: ReturnType<typeof openStore>,
  notify: () => void,
  signal: AbortSignal,
  read = readSignals,
) {
  const db = store.pulls;
  // Links in different tasks share a GitHub node. Never let a late batch
  // replace a newer result or restore eligibility on another task's old head.
  const latest = new Map<string, symbol>();
  const errors = new Map<string, { delay: number; until: number }>();
  const trusted = (p: Pull) => store.trust().orgs.includes(p.repo.split("/")[0]);
  let running = false,
    limitedUntil = 0;
  function retry(id: string) {
    const delay = Math.min(900000, (errors.get(id)?.delay ?? 15000) * 2);
    errors.set(id, { delay, until: Date.now() + delay });
  }
  function accept({ task, pull }: Target, next: Pull | undefined) {
    if (
      !trusted(pull) ||
      !next ||
      next.node !== pull.node ||
      next.repo !== pull.repo ||
      next.number !== pull.number
    )
      return false;
    const current = db.current(task, pull);
    if (
      current &&
      current.node === pull.node &&
      current.head === pull.head &&
      current.target === pull.target &&
      current.state === pull.state &&
      current.checkedAt === pull.checkedAt
    ) {
      db.save(task, next);
      return true;
    }
    return false;
  }
  async function refresh(targets: Target[], automatic = false) {
    const requested = new Set(targets.map((t) => t.pull.node));
    const groups = Map.groupBy(db.linked([...requested]), (t) => t.pull.node);
    const ids = [...requested].filter((id) => groups.has(id));
    let failed = false;
    let verified = 0;
    for (let i = 0; i < ids.length && !signal.aborted; i += 25) {
      if (automatic && !db.polling().seconds) break;
      const batch = ids.slice(i, i + 25);
      const allowed = batch.filter((id) => groups.get(id)?.every((t) => trusted(t.pull)));
      if (allowed.length !== batch.length) failed = true;
      if (!allowed.length) continue;
      const attempts = new Map(allowed.map((id) => [id, store.merges.observable(id)]));
      const request = Symbol();
      for (const id of allowed) latest.set(id, request);
      const results = await read(allowed).catch((error) => {
        if (error instanceof RateLimited) limitedUntil = Date.now() + 900000;
        return new Map<string, Pull>();
      });
      if (signal.aborted) return false;
      for (const id of allowed) {
        if (latest.get(id) !== request) continue;
        latest.delete(id);
        const linked = groups.get(id) ?? [];
        const result = results.get(id);
        if (result && linked.map((t) => accept(t, result)).every(Boolean)) {
          store.merges.observe(result, attempts.get(id));
          verified++;
          errors.delete(id);
        } else {
          retry(id);
          failed = true;
        }
      }
      notify();
      if (Date.now() < limitedUntil) break;
    }
    if (failed && !automatic)
      throw Error("Unable to refresh some pull requests. Check access and reconnect.");
    // Superseded or truncated batches cannot authorize a recovery decision.
    return verified === requested.size;
  }
  let observed: ((task: string) => void) | undefined;
  async function tick(forceTask?: string) {
    if (signal.aborted || running || Date.now() < limitedUntil) return;
    const { seconds } = db.polling();
    if (!seconds) return;
    const due = db
      .active()
      .filter(
        ({ task, pull }) =>
          trusted(pull) &&
          Date.now() >= (errors.get(pull.node)?.until ?? 0) &&
          (task === forceTask || Date.now() - (pull.checkedAt ?? 0) >= interval(seconds, pull)),
      );
    if (!due.length) return;
    running = true;
    try {
      await refresh(due, true);
      if (!signal.aborted) for (const task of new Set(due.map((t) => t.task))) observed?.(task);
    } catch {
      console.warn("Could not store GitHub statuses. Retrying later.");
    } finally {
      running = false;
    }
  }
  const timer = setInterval(() => void tick(), 5000).unref();
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
  return {
    onPoll(callback: (task: string) => void) {
      observed = callback;
    },
    refresh,
    tick,
    stale: (p: Pull) => errors.has(p.node),
  };
}
