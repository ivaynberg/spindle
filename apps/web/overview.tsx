import type { PullHistory, Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { GitPullRequest, PanelRight, Plus } from "lucide-react";
import { api, queryClient } from "./client";
import { ClosedPulls, resolution } from "./closed-pulls";
import { Attempt, MergeDialog, type Merges } from "./manual-merge";
import { MergePolicy } from "./merge-policy";
import { Readiness } from "./readiness";
import { type Prepare, StatusActions } from "./signals";
import { TaskBadge, threadIdentity } from "./task-badge";
import { ThreadStatus } from "./thread-status";
import "./overview.css";

function time(at: number) {
  return at ? (
    <time dateTime={new Date(at).toISOString()}>
      {new Date(at).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })}
    </time>
  ) : null;
}
function Activity({ group, items }: { group: Thread[]; items: PullHistory["items"] }) {
  const events = [
    ...group.map((t) => ({ key: t.id, at: t.activityAt, text: `Thread activity · ${t.title}` })),
    ...items.map((p) => ({
      key: p.node,
      at: p.stateObservedAt ?? 0,
      text: `${p.repo} #${p.number} · ${p.state} observed`,
    })),
  ]
    .filter((e) => e.at)
    .sort((a, b) => b.at - a.at)
    .slice(0, 6);
  if (!events.length) return null;
  return (
    <>
      <h2>Recent activity</h2>
      {events.map((e) => (
        <div className="task-event" key={e.key}>
          {time(e.at)}
          <span>{e.text}</span>
        </div>
      ))}
    </>
  );
}
export function TaskInspector({ group }: { group: Thread[] }) {
  const repos = new Set(group.flatMap((t) => t.repos.map((r) => r.repo)));
  return (
    <aside id="inspector">
      <header>
        <PanelRight />
        Inspector
      </header>
      {group.length > 0 && (
        <>
          <h3>Task</h3>
          <p>{group[0].taskTitle}</p>
          <h3>Task repositories</h3>
          {repos.size ? [...repos].map((r) => <p key={r}>{r}</p>) : <p>No repositories attached</p>}
          <h3>Branches</h3>
          {[...new Set(group.flatMap((t) => t.repos.map((r) => r.branch)))].map((b) => (
            <p key={b}>{b}</p>
          ))}
        </>
      )}
    </aside>
  );
}
export function Overview({
  deleteButton,
  merges,
  prepare,
  group,
  add,
  online,
}: {
  deleteButton: React.ReactNode;
  merges: Merges;
  group: Thread[];
  prepare: Prepare;
  add: () => void;
  online: boolean;
}) {
  const { id, delivery } = group[0];
  const { history, merge } = merges;
  const refresh = useMutation({
    onMutate: () => {
      if (!merge.isPending) merge.reset();
    },
    mutationFn: () => api.refreshPulls.mutate(id),
    onSettled: async () => {
      await Promise.all(
        ["threads", "pulls"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
  const { items = [], pending = [] } = history.data ?? {};
  const results = history.data?.eligibility;
  const blocked = Object.values(results ?? {}).filter((r) => r.blockers.length).length;
  const settled = group.filter((t) => t.settled).length;
  const count = items.filter((p) => p.state !== "Merged" && !resolution(history.data, p)).length;
  return (
    <div className="task-overview">
      <div>
        <div className="task-summary">
          <span role="status">
            {group[0].taskComplete && <strong className="task-complete">Complete · </strong>}
            {settled} of {group.length} settled
            {history.data && (
              <>
                {" "}
                · {count} outstanding {count === 1 ? "PR" : "PRs"}
                {online && !history.isError && blocked > 0 && ` · ${blocked} blocked`}
              </>
            )}
          </span>
          {deleteButton}
          {!group[0].archived && (
            <Button onClick={add}>
              <Plus /> New thread
            </Button>
          )}
        </div>
        {group[0].planStatus && (
          <Link to={`/delivery/${group[0].task}`}>
            Delivery conversation ·{" "}
            {group[0].planStatus === "question" ? "Needs input" : "Review plan"}
          </Link>
        )}
        {history.data && (
          <ClosedPulls history={history.data} id={id} online={online && !history.isError} />
        )}
        {history.data?.plan && history.data.plan.status !== "complete" && (
          <MergePolicy
            items={items}
            key={group[0].task}
            task={group[0].task}
            plan={history.data.plan}
            online={online && !history.isError}
          />
        )}
        {delivery && (delivery.gates.length > 0 || (!delivery.closed && !history.data?.plan)) && (
          <div className="delivery-note">
            <strong>Waiting for delivery</strong>
            <br />
            {delivery.gates.length
              ? delivery.gates.map((gate) => <div key={gate}>{gate}</div>)
              : "Spindle won’t start merging when checks pass."}
          </div>
        )}
        <h2>
          Pull requests {history.data && <small>{items.length}</small>}
          {(items.length > 0 || pending.length > 0) && (
            <Button
              variant="ghost"
              disabled={!online}
              aria-disabled={refresh.isPending}
              onClick={() => {
                if (!refresh.isPending) refresh.mutate();
              }}
            >
              {refresh.isPending ? "Checking…" : refresh.error ? "Retry" : "Refresh"}
            </Button>
          )}
        </h2>
        {history.isPending && <p>Loading pull requests…</p>}
        {history.isError && (
          <p role="alert">
            Couldn’t load history. <Button onClick={() => history.refetch()}>Retry</Button>
          </p>
        )}
        {history.data?.stale && !refresh.error && (
          <p role="status">GitHub unavailable. Showing saved statuses.</p>
        )}
        {refresh.error && <p role="alert">{refresh.error.message}</p>}
        <MergeDialog controls={merges} />
        {merge.isPending && merge.variables.id === id && (
          <p role="status">
            Checking and submitting {merge.variables.repo} #{merge.variables.number}…
          </p>
        )}
        {merge.error && merge.variables.id === id && <p role="alert">{merge.error.message}</p>}
        {pending.map((p) => (
          <p key={p.repo + p.branch}>
            {p.repo} · {p.branch} creation unverified. Refresh to check.
          </p>
        ))}
        {history.data && !items.length && !pending.length && <p>No pull requests</p>}
        {items.map((p) => (
          <div key={p.node}>
            <details>
              <summary id={`merge-pr-${p.node}`}>
                <GitPullRequest />
                <span>
                  {p.title}
                  <small>
                    {p.repo} #{p.number} · {p.head.slice(0, 8)}
                  </small>
                  <Readiness result={results?.[p.node]} online={online && !history.isError} />
                </span>
                <small data-pr={p.state}>
                  {resolution(history.data, p) ??
                    (p.state === "Queued"
                      ? "Merge queued"
                      : p.state === "Closed"
                        ? "Closed · blocked"
                        : p.state)}
                </small>
              </summary>
              <p>
                {p.branch} → {p.target} · {p.head.slice(0, 8)}
                {p.parent && ` · Follow-up to #${p.parent}`}
              </p>
              {online &&
                !history.isError &&
                results?.[p.node]?.details.map((detail) => <p key={detail}>{detail}</p>)}
              {merges.actions
                .filter((a) => a.node === p.node)
                .map((a) => (
                  <div className="merge-row" key={a.node}>
                    <Button aria-label={a.label} onClick={a.run}>
                      Merge…
                    </Button>
                  </div>
                ))}
            </details>
            <Attempt last={history.data?.attempts?.[p.node]} />
            <StatusActions pull={p} settled prepare={prepare} />
          </div>
        ))}
        <h2>
          Threads <small>{group.length}</small>
        </h2>
        {group.map((t) => (
          <Link key={t.id} {...threadIdentity(t)} to={`/thread/${t.id}`}>
            <TaskBadge value={t.taskBadge} />
            <span>
              {t.title}
              {items.some(
                (p) =>
                  results?.[p.node]?.edits &&
                  t.repos.some((r) => r.repo === p.repo && r.branch === p.branch),
              ) && <small data-pr="Open">Downstream edits · request publication</small>}
            </span>
            <ThreadStatus thread={t} identity={threadIdentity(t).title} />
            {time(t.activityAt)}
          </Link>
        ))}
        <Activity group={group} items={items} />
      </div>
    </div>
  );
}
