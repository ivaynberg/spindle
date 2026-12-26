import type { Thread } from "@spindle/api-contracts";
import {
  type Batch,
  type Board,
  type Decision,
  type Destination,
  type Permission,
  permissions,
} from "@spindle/assignments";
import { Button } from "@spindle/ui-primitives";
import { useLayoutEffect, useRef, useState } from "react";

const current: Destination = { kind: "current" };
function name(t: Destination) {
  return t.kind === "current" ? "Current task" : t.title;
}
type Notify = Extract<Decision, { op: "approve" }>["notify"];
export function AssignmentReview({
  batch,
  board,
  threads,
  task,
  send,
}: {
  batch: Batch;
  board: Board;
  threads: Thread[];
  task: string;
  send: (d: Decision) => void;
}) {
  const { jobs, plan, version, suggestions } = batch.proposal;
  const existing = [
    ...new Map(
      threads
        .filter((t) => t.task !== task)
        .map((t) => [t.task, { kind: "existing" as const, task: t.task, title: t.taskTitle }]),
    ).values(),
  ];
  const [routes, set] = useState<Destination[]>(() =>
    jobs.map((j) =>
      j.newTask
        ? { kind: "new", title: j.newTask }
        : (existing.find((t) => t.title === j.suggestedTask) ?? current),
    ),
  );
  const [pick, choose] = useState<number>();
  const [query, search] = useState("");
  const [review, show] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const pickerRefs = useRef(new Map<number, HTMLButtonElement>());
  const previous = useRef({ pick, review });
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { pick, review };
    if (pick !== undefined) searchBox.current?.focus();
    else if (last.pick !== undefined) pickerRefs.current.get(last.pick)?.focus();
    else if (last.review !== review) heading.current?.focus();
  }, [pick, review]);
  const [notify, when] = useState<Notify>("all");
  const [access, change] = useState<Record<string, Permission>>({});
  const destinations = [
    ...new Map(routes.filter((t) => t.kind !== "current").map((t) => [name(t), t])).values(),
  ];
  const choices = [current, ...existing, ...destinations.filter((t) => t.kind === "new")];
  const key = query.trim().toLowerCase();
  const match =
    choices.some((t) => name(t).toLowerCase() === key) ||
    threads.some((t) => t.task === task && t.taskTitle.toLowerCase() === key);
  function apply(t: Destination) {
    set(routes.map((r, i) => (pick === -1 || pick === i ? t : r)));
    choose(undefined);
  }
  function picker(i: number, label: string) {
    return (
      <Button
        variant="outline"
        type="button"
        ref={(el) => {
          if (el) pickerRefs.current.set(i, el);
          else pickerRefs.current.delete(i);
        }}
        aria-label={`Destination for ${i < 0 ? "all" : jobs[i].title}: ${label}`}
        onClick={() => {
          search("");
          choose(i);
        }}
      >
        {label} ⌄
      </Button>
    );
  }
  function grantKey(t: Destination, n: string) {
    return JSON.stringify([t, n]);
  }
  function approve(always: boolean) {
    send({
      op: "approve",
      batch: batch.id,
      always,
      notify,
      routes: routes.map((destination) => ({
        destination,
        grants: board.documents.flatMap((doc) => {
          const mode = access[grantKey(destination, doc.name)];
          return mode && mode !== "Inherited"
            ? [{ name: doc.name, version: doc.version, mode }]
            : [];
        }),
      })),
    });
  }
  const stale = board.documents.find((d) => d.name === plan)?.version !== version;
  return (
    <div className="assignment-card">
      <div className="assignment-head">
        <h2 ref={heading} tabIndex={-1}>
          <strong>{review ? "Confirm assignments" : `Review ${jobs.length} assignments`}</strong>
        </h2>
        <small>
          {plan} · v{version}
        </small>
      </div>
      {pick !== undefined ? (
        <div>
          <label>
            Find or name a task
            <input
              ref={searchBox}
              value={query}
              onChange={(e) => search(e.target.value)}
              maxLength={128}
              placeholder="Search tasks"
              onKeyDown={(e) => {
                if (e.key === "Escape") choose(undefined);
              }}
            />
          </label>
          <div className="assignment-options">
            {choices
              .filter((t) => name(t).toLowerCase().includes(key))
              .map((t) => (
                <Button key={JSON.stringify(t)} variant="ghost" onClick={() => apply(t)}>
                  {name(t)} {t.kind === "new" ? "· New" : ""}
                </Button>
              ))}
          </div>
          <div className="assignment-actions">
            {key && !match && (
              <Button onClick={() => apply({ kind: "new", title: query.trim() })}>
                Create “{query.trim()}”
              </Button>
            )}
            {pick === -1 && (
              <Button
                variant="outline"
                onClick={() => {
                  const taken = new Set(threads.map((t) => t.taskTitle.toLowerCase()));
                  set(
                    jobs.map(({ title }) => {
                      let n = title;
                      let suffix = 2;
                      while (taken.has(n.toLowerCase())) n = `${title.slice(0, 115)} (${suffix++})`;
                      taken.add(n.toLowerCase());
                      return { kind: "new", title: n };
                    }),
                  );
                  choose(undefined);
                }}
              >
                New task per thread
              </Button>
            )}
            <Button variant="outline" onClick={() => choose(undefined)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          {!review && (
            <div className="assignment-row">
              <strong>Assign all to</strong>
              {picker(
                -1,
                new Set(routes.map(name)).size === 1 ? name(routes[0]) : "Mixed destinations",
              )}
            </div>
          )}
          {jobs.map((j, i) => (
            <div key={j.title} className="assignment-row">
              <div>
                <strong>{j.title}</strong>
                <p>{j.brief}</p>
                {j.suggestedTask && <small>Suggested · {j.suggestedTask}</small>}
              </div>
              {review ? (
                <small>{name(routes[i])}</small>
              ) : (
                picker(i, name(routes[i]) + (routes[i].kind === "new" ? " · New" : ""))
              )}
            </div>
          ))}
          {review && (
            <>
              {destinations.map((t) => (
                <div key={JSON.stringify(t)}>
                  <strong>
                    {name(t)} · {t.kind === "new" ? "New task" : "Existing task"}
                  </strong>
                  <p>
                    {t.kind === "new"
                      ? "All threads in this task and its descendants inherit eligible documents. Explicit grants apply to this task."
                      : "Only the assigned threads inherit access. No other threads in this task receive it."}
                  </p>
                  {board.documents.map((doc) => {
                    const k = grantKey(t, doc.name),
                      suggestion = suggestions?.find((s) => s.name === doc.name);
                    return (
                      <label key={k} className="assignment-row">
                        <div>
                          {doc.name} · v{doc.version}
                          <p>
                            {doc.visibility === "Private"
                              ? "Private by default"
                              : "Read-only by default"}
                            {suggestion && ` · Suggested ${suggestion.mode} — ${suggestion.reason}`}
                          </p>
                        </div>
                        <select
                          aria-label={`${name(t)} · ${doc.name} · v${doc.version}`}
                          value={access[k] ?? "Inherited"}
                          onChange={(e) => change({ ...access, [k]: e.target.value as Permission })}
                        >
                          {permissions.map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </select>
                      </label>
                    );
                  })}
                </div>
              ))}
              <div>
                <label>
                  Planner notifications
                  <select value={notify} onChange={(e) => when(e.target.value as Notify)}>
                    <option value="all">Resume after all reports or a blocker</option>
                    <option value="each">Resume on each update</option>
                    <option value="inbox">Leave unread until next interaction</option>
                  </select>
                </label>
                <p>
                  {destinations.length
                    ? "This approval covers only these assignments and document grants."
                    : "Allow approves this batch once. Always allow also changes this task’s sibling policy."}
                </p>
              </div>
            </>
          )}
          <div>
            {stale && <p role="alert">Plan changed. Request a new proposal before launching.</p>}
            <div className="assignment-actions">
              <Button variant="outline" onClick={() => send({ op: "deny", batch: batch.id })}>
                Deny
              </Button>
              {stale ? (
                <Button onClick={() => approve(false)}>Request fresh proposal</Button>
              ) : review ? (
                <>
                  <Button variant="ghost" onClick={() => show(false)}>
                    Back
                  </Button>
                  {!destinations.length && (
                    <Button variant="outline" onClick={() => approve(true)}>
                      Always allow for this task
                    </Button>
                  )}
                  <Button onClick={() => approve(false)}>Allow once</Button>
                </>
              ) : (
                <Button onClick={() => show(true)}>Review access</Button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
