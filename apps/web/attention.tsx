import type { Thread } from "@spindle/api-contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { Pinned, PinRow } from "./pins";
import { quickChange, usePrefs } from "./preferences";
import { TaskBadge, threadIdentity } from "./task-badge";
import { state, states, ThreadStatus } from "./thread-status";

function Delivery({ items }: { items: Thread[] }) {
  return (
    <div className="group delivery">
      <h3>
        Delivery<span>{items.length}</span>
      </h3>
      {items.map((t) => {
        const d = t.delivery;
        if (!d) return null;
        const counts = [
          d.gates.length && (d.gates.length === 1 ? "1 gated PR" : `${d.gates.length} gated PRs`),
          d.closed && `${d.closed} closed · blocked`,
          d.pending && `${d.pending} unverified`,
          d.open && `${d.open} open`,
          d.queued && `${d.queued} queued`,
        ].filter(Boolean);
        return (
          <PinRow key={t.task} kind="task" t={t}>
            <Link to={`/task/${t.task}`} title={t.taskTitle}>
              <span className="badge-heading">
                <TaskBadge value={t.taskBadge} />
                <TaskLabel title={t.taskTitle} />
              </span>
              <small>Waiting for delivery</small>
              <small>{counts.join(" · ")}</small>
            </Link>
          </PinRow>
        );
      })}
    </div>
  );
}
function Folder({
  label,
  k,
  children,
  fold = false,
}: {
  label: string;
  k: string;
  children: React.ReactNode;
  fold?: boolean;
}) {
  const [open, set] = useState(() => (localStorage[k] ? localStorage[k] === "yes" : !fold));
  return (
    <div>
      <button
        className="fold"
        type="button"
        aria-expanded={open}
        onClick={() => {
          localStorage[k] = open ? "no" : "yes";
          set(!open);
        }}
      >
        <ChevronRight />
        {label}
      </button>
      {open && children}
    </div>
  );
}
function TaskLabel({ title }: { title: string }) {
  const suffix = title.match(/ \(\d+\)$/)?.[0];
  if (!suffix) return <span>{title}</span>;
  return (
    <span className="thread-label">
      <span>{title.slice(0, -suffix.length)}</span>
      <span className="whitespace-pre!">{suffix}</span>
    </span>
  );
}
function Row({ t }: { t: Thread }) {
  const description = useId();
  const identity = threadIdentity(t);
  return (
    <PinRow t={t}>
      <Link
        {...identity}
        aria-describedby={`${description}-task ${description}`}
        to={`/thread/${t.id}`}
      >
        <i className={state(t) === 1 ? "busy" : "waiting"} />
        <TaskBadge value={t.taskBadge} />
        <span hidden id={`${description}-task`}>
          {identity["aria-description"]}
        </span>
        <span className="thread-summary">
          <span className="thread-label">
            {t.title.length > 24 ? (
              <>
                <span>{t.title.slice(0, -10)}</span>
                <span>{t.title.slice(-10)}</span>
              </>
            ) : (
              t.title
            )}
          </span>
          <ThreadStatus identity={identity.title} thread={t} id={description} />
        </span>
      </Link>
    </PinRow>
  );
}
export function Attention({ threads }: { threads: Thread[] }) {
  const { grouping, nextWaiting } = usePrefs((s) => s.values);
  const byTask = grouping === "task";
  const nav = useNavigate();
  const tasks = Map.groupBy(threads, (t) => t.task);
  const delivery = [...tasks.values()]
    .map((group) => group[0])
    .filter((t) => t.delivery && t.planStatus !== "question");
  const questions = useMemo(
    () =>
      [...Map.groupBy(threads, (t) => t.task).values()]
        .map((g) => g[0])
        .filter((t) => t.planStatus === "question"),
    [threads],
  );
  const multi = [...tasks.values()].some((g) => g.length > 1);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      if (
        e.altKey &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        nextWaiting !== "off" &&
        e.code === nextWaiting
      ) {
        const waiting = [
          ...questions.map((t) => `/delivery/${t.task}`),
          ...threads.filter((t) => state(t) === 0).map((t) => `/thread/${t.id}`),
        ];
        const next = waiting[(waiting.indexOf(location.pathname) + 1) % waiting.length];
        if (next) {
          e.preventDefault();
          void nav({ to: next });
        }
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [nav, threads, nextWaiting, questions]);
  return (
    <div className="attention">
      {multi && (
        <button
          className="view-switch"
          type="button"
          onClick={() => {
            quickChange({ grouping: byTask ? "thread" : "task" });
          }}
        >
          Group by {byTask ? "thread" : "task"} ⇄
        </button>
      )}
      <Pinned threads={threads} />
      {[0, 1, null, 2, 3].map((n) => {
        if (n === null)
          return delivery.length ? <Delivery key="delivery" items={delivery} /> : null;
        const label = states[n];
        const items = threads.filter(
          (t) =>
            !t.delivery &&
            (byTask ? Math.min(...(tasks.get(t.task) ?? []).map(state)) === n : state(t) === n),
        );
        if (!items.length && !(n === 0 && questions.length)) return null;
        return (
          <div key={label} className="group">
            <h3>
              {label}
              <span>{items.length + (n === 0 ? questions.length : 0)}</span>
            </h3>
            {n === 0 &&
              questions.map((t) => (
                <PinRow key={t.task} kind="task" t={t}>
                  <Link className="delivery-question" to={`/delivery/${t.task}`}>
                    <span className="badge-heading">
                      <TaskBadge value={t.taskBadge} />
                      <TaskLabel title={t.taskTitle} />
                    </span>
                    <small>Delivery · Needs input</small>
                  </Link>
                </PinRow>
              ))}
            {[...Map.groupBy(items, (t) => t.task)].map(([task, group]) => {
              const first = group.toSorted((a, b) => state(a) - state(b))[0];
              if (tasks.get(task)?.length === 1) return <Row key={task} t={first} />;
              const k = byTask ? `task-${task}` : label + task;
              return (
                <div key={k} className="family">
                  <PinRow kind="task" t={first}>
                    <Link to={`/task/${task}`} aria-label={first.taskTitle} title={first.taskTitle}>
                      <TaskBadge value={first.taskBadge} />
                      <TaskLabel title={first.taskTitle} />
                    </Link>
                  </PinRow>
                  <Folder
                    k={k}
                    label={
                      byTask
                        ? states
                            .map((s, i) => {
                              const count = group.filter((t) => state(t) === i).length;
                              return count ? `${count} ${s}` : "";
                            })
                            .filter(Boolean)
                            .join(" · ")
                        : `${group.length} here`
                    }
                  >
                    {byTask
                      ? states.map((s, i) => {
                          const children = group
                            .filter((t) => state(t) === i)
                            .map((t) => <Row key={t.id} t={t} />);
                          return children.length ? (
                            <Folder key={s} k={k + s} label={s} fold={i > 1}>
                              {children}
                            </Folder>
                          ) : null;
                        })
                      : group.map((t) => <Row t={t} key={t.id} />)}
                  </Folder>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
