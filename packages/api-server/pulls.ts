import type { MergeInput, PullInput, PullKey, Recovery } from "@spindle/api-contracts";
import { generatePullDraft } from "@spindle/automatic-titles";
import type { openStore } from "@spindle/conversation-store";
import { eligibility, proposeRecovery } from "@spindle/delivery";
import {
  findPull,
  openPull,
  type publication,
  reopenPull,
  submitMerge,
  usesQueue,
} from "@spindle/github-push";
import type { bridge } from "@spindle/workspace-bridge";
export function pullService(
  store: ReturnType<typeof openStore>,
  lock: ReturnType<typeof bridge>["withRepository"],
  publish: ReturnType<typeof publication>,
  notify: () => void,
  signal: AbortSignal,
  polling: ReturnType<typeof import("./poll").monitor>,
) {
  const db = store.pulls;
  const started = Date.now();
  function scope(id: string, repo: string) {
    const { task } = store.thread(id);
    if (
      signal.aborted ||
      !store.trust().orgs.includes(repo.split("/")[0]) ||
      !store.taskThreads(task).some((t) => store.thread(t.id).repos.some((r) => r.repo === repo))
    )
      throw Error("Repository unavailable for this task.");
    return task;
  }
  function assess(
    task: string,
    items: ReturnType<typeof db.list>,
    plan = store.delivery.get(task),
  ) {
    const owners = store.trust().orgs;
    return eligibility(
      items,
      plan,
      (p) =>
        (p.checkedAt ?? 0) < started || polling.stale(p) || !owners.includes(p.repo.split("/")[0]),
    );
  }
  function delivery(task: string) {
    const plan = store.delivery.get(task);
    return plan && { ...plan, eligibility: assess(task, db.list(task), plan) };
  }
  function history(id: string) {
    const { task } = store.thread(id);
    const items = db.list(task);
    const plan = store.delivery.get(task);
    return {
      items,
      attempts: Object.fromEntries(
        items.flatMap((p) => {
          const a = store.merges.get(p.node);
          return a ? [[p.node, a]] : [];
        }),
      ),
      plan: plan && {
        automatic: plan.automatic,
        approved: plan.approved,
        version: plan.version,
        status: plan.status,
        resolutions: plan.resolutions,
        revision: plan.revision,
        savedOrder: plan.savedOrder,
      },
      eligibility: assess(task, items, plan),
      stale: items.some(polling.stale),
      pending: db.pending(task),
    };
  }
  async function lookup({ id, repo, number }: PullKey, node?: string) {
    return lock(id, repo, async () => {
      const task = scope(id, repo);
      const {
        items: [pull],
      } = await findPull(repo, number);
      if (node) {
        if (node !== pull.node) throw Error("PR identity changed. Look up again.");
        scope(id, repo);
        db.save(task, pull);
        void polling.tick(task);
        notify();
      }
      return pull;
    });
  }
  async function recover(task: string, p: ReturnType<typeof db.pending>[number]) {
    const { items, repository } = await findPull(p.repo, p.branch);
    if (repository !== p.repository) throw Error("GitHub repository identity changed.");
    const matches = items.filter((x) => x.head === p.head && x.target === p.target);
    if (matches.length !== 1)
      throw Error(
        "Creation still unverified. Check GitHub and reconnect. No request was repeated.",
      );
    db.save(task, { ...matches[0], parent: p.parent }, true);
  }
  async function refresh(id: string, requireComplete = false) {
    const { pending } = history(id);
    const failures = [];
    for (const p of pending) {
      try {
        await lock(id, p.repo, async () => {
          const task = scope(id, p.repo);
          await recover(task, p);
        });
      } catch {
        failures.push(`${p.repo}/${p.branch}`);
      }
    }
    notify();
    try {
      const complete = await polling.refresh(
        history(id).items.map((pull) => ({ task: scope(id, pull.repo), pull })),
      );
      if (!signal.aborted) schedule(store.thread(id).task);
      if (requireComplete && !complete) throw Error();
    } catch {
      failures.push("GitHub checks and reviews");
    }
    if (failures.length)
      throw Error(
        "Could not verify " +
          failures.join(", ") +
          ". Showing saved history. Reconnect to check again.",
      );
  }
  async function create(input: PullInput) {
    const { id, repo, parent, token, revision, title, body } = input;
    await lock(id, repo, async () => {
      const task = scope(id, repo);
      const before = await publish({ id, repo, pull: true }, undefined, true);
      const { branch, head, target } = before;
      if (before.head === before.base) throw Error("No changes against the target branch.");
      if (before.revision !== revision || before.status !== (token ? "ready" : "current"))
        throw Error("Branch changed. Refresh the review.");
      if (
        parent &&
        !db
          .list(task)
          .some(
            (p) =>
              p.repo === repo && p.number === parent && p.state === "Merged" && p.branch !== branch,
          )
      )
        throw Error("Follow-ups need a new branch in the same repository.");
      if (db.pending(task).some((p) => p.repo === repo && p.branch === branch))
        throw Error("Reconnect to verify the pending request first.");
      const { repository, items } = await findPull(repo, branch);
      if (
        items.some(
          (p) =>
            p.state === "Open" || p.state === "Queued" || (p.head === head && p.target === target),
        )
      )
        throw Error("This change already has a pull request. Link it from the inspector.");
      const checked = await publish({ id, repo, pull: true }, token, true);
      if (checked.status !== "current" || checked.revision !== revision)
        throw Error("Check the GitHub head and refresh before creating a PR.");
      const p = { repo, branch, head, target, parent, repository };
      scope(id, repo);
      db.reserve(task, p);
      try {
        const created = await openPull(repo, repository, branch, target, title, body);
        db.save(task, { ...created, parent }, true);
        void polling.tick(task);
      } catch {
        throw Error(
          "Creation outcome unknown. Close review and reconnect in Pull requests. No automatic retry.",
        );
      } finally {
        notify();
      }
    });
  }
  async function draft(id: string, repo: string, revision: string) {
    const preview = await lock(id, repo, () => publish({ id, repo, pull: true }, undefined, true));
    if (preview.revision !== revision) throw Error("Refresh to review the new commit.");
    try {
      return await generatePullDraft(
        store.thread(id).agent,
        preview.files.map((f) => `${f.path}\n${f.patch}`).join("\n"),
        signal,
        store.environment,
      );
    } catch {
      throw Error("Draft unavailable. Write a title and description or try again.");
    }
  }

  const recovery = db.linked(store.merges.pending());
  if (recovery.length) void polling.refresh(recovery).catch(() => {});

  function confirmed(input: MergeInput, automaticVersion?: number) {
    const { node, repo, id, number, head, target, revision, previous } = input;
    const task = scope(id, repo);
    const h = history(id);
    const p = h.items.find((p) => p.node === node && p.repo === repo && p.number === number);
    if (!p || p.head !== head || p.target !== target)
      throw Error("Head or target changed. Review the new commit before confirming again.");
    if (
      automaticVersion !== undefined &&
      (!h.plan?.automatic ||
        h.plan.version !== automaticVersion ||
        h.plan.status !== "ready" ||
        h.plan.approved !== revision ||
        db.pending(task).length)
    )
      throw Error("Automatic approval changed.");
    const last = h.attempts[node];
    if ((last?.id ?? 0) !== previous || last?.blocked)
      throw Error("Merge already submitted. Refresh to check GitHub.");
    if ((h.plan?.revision ?? 0) !== revision || h.eligibility[node]?.blockers.length !== 0)
      throw Error("Eligibility changed. Review the current blockers and confirm again.");
    return { task, p };
  }
  async function merge(input: MergeInput, automaticVersion?: number) {
    const { task, p } = confirmed(input, automaticVersion);
    const queue = await usesQueue(p);
    // Read prerequisites first and the requested PR last. A superseded read cannot authorize a write.
    const plan = store.delivery.get(task);
    const upstream = new Set(
      plan?.edges.flatMap(([from, to]) =>
        plan.pulls[to].node === p.node ? [plan.pulls[from].node] : [],
      ),
    );
    const items = db.list(task).filter((x) => upstream.has(x.node));
    items.push(p);
    const fresh = await polling.refresh(items.map((pull) => ({ task, pull })));
    if (!fresh) throw Error("Checks changed during refresh. Review again.");
    const { p: current } = confirmed(input, automaticVersion);
    store.merges.begin(task, current, input.revision);
    try {
      await submitMerge(current, queue);
    } catch {
      // A lost response does not establish whether GitHub accepted the mutation.
    } finally {
      store.merges.sent(p.node);
      notify();
    }
    await polling.refresh([{ task, pull: current }]).catch(() => {});
    if (signal.aborted) return;
    const result = store.merges.get(p.node)?.outcome;
    if (result !== "Merged" && result !== "Queued")
      throw Error(
        result === "Unverified"
          ? "Result unknown. Refresh to check GitHub before retrying."
          : "Merge not confirmed. Review GitHub and the current head before trying again.",
      );
  }
  // Coalesce remote observations per task. Internal preflight reads do not
  // schedule retries. A recorded attempt always requires manual recovery.
  const running = new Set<string>(),
    pending = new Set<string>();
  function schedule(task: string) {
    if (signal.aborted || !store.delivery.get(task)?.automatic) return;
    pending.add(task);
    if (running.has(task)) return;
    running.add(task);
    queueMicrotask(() => void drain(task));
  }
  async function drain(task: string) {
    try {
      while (!signal.aborted && pending.delete(task)) {
        const id = store.taskThreads(task)[0]?.id;
        if (!id) break;
        const h = history(id);
        const plan = h.plan;
        if (
          !plan?.automatic ||
          plan.status !== "ready" ||
          plan.approved !== plan.revision ||
          h.pending.length
        )
          continue;
        for (const { node, repo, number, head, target } of h.items) {
          if (signal.aborted || pending.has(task)) break;
          if (h.attempts[node] || h.eligibility[node]?.blockers.length !== 0) continue;
          try {
            await merge(
              {
                id,
                node,
                repo,
                number,
                head,
                target,
                previous: 0,
                revision: plan.revision,
                confirmed: true,
              },
              plan.version,
            );
          } catch {
            // A changed snapshot or an unsuccessful attempt cannot authorize a retry.
          }
        }
      }
    } finally {
      running.delete(task);
    }
  }
  store.delivery.onAutomatic(schedule);
  polling.onPoll(schedule);
  const busy = new Set<string>();
  async function recoverClosed({ id, node, version, decision }: Recovery) {
    const task = store.thread(id).task;
    const pull = db.list(task).find((x) => x.node === node);
    if (!pull || busy.has(node)) throw Error("Recovery unavailable. Refresh and try again.");
    busy.add(node);
    try {
      scope(id, pull.repo);
      await refresh(id, true);
      const plan = store.delivery.get(task);
      const current = plan?.pulls.find((x) => x.node === node);
      if (
        !plan ||
        plan.version !== version ||
        current?.state !== "Closed" ||
        plan.resolutions?.some((r) => r.node === node)
      )
        throw Error("Delivery changed. Review the latest pull requests.");
      for (const x of plan.pulls) scope(id, x.repo);
      if (decision.action === "reopen") {
        try {
          await reopenPull(node);
          await refresh(id, true);
          const state = db.current(task, pull)?.state;
          if (state !== "Open" && state !== "Queued") throw Error();
        } catch {
          throw Error(
            "Reopen unverified. Check GitHub again before retrying. No request was repeated.",
          );
        }
        return null;
      }
      const proposed = proposeRecovery(plan, { node, replacement: decision.replacement });
      if (decision.action === "preview")
        return { revision: proposed.revision, order: proposed.savedOrder ?? "" };
      if (proposed.revision !== decision.revision)
        throw Error("Revision changed. Check dependencies again.");
      store.delivery.approveRecovery(task, proposed);
      notify();
      return null;
    } finally {
      busy.delete(node);
    }
  }
  return { merge, delivery, history, lookup, create, refresh, draft, recoverClosed };
}
