import type { TaskTarget, Thread } from "@spindle/api-contracts";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePopup } from "./popup";
import { TaskBadge } from "./task-badge";

const key = "spindle.taskName";
const selectedKey = "spindle.taskTarget";
function readTarget(): TaskTarget | undefined {
  const saved = sessionStorage.getItem(selectedKey);
  if (saved) return JSON.parse(saved);
}
function summarize(threads: Thread[]) {
  const groups = new Map<string, Thread[]>();
  for (const thread of threads) {
    if (thread.archived) continue;
    const group = groups.get(thread.task) ?? [];
    group.push(thread);
    groups.set(thread.task, group);
  }
  return Array.from(groups, ([id, group]) => {
    const latest = group.reduce((a, b) => (a.activityAt >= b.activityAt ? a : b));
    const target = {
      id,
      title: latest.taskTitle,
      settled: Boolean(latest.taskComplete),
    };
    return { target, latest, agent: group.at(-1)?.agent };
  }).sort((a, b) => b.latest.activityAt - a.latest.activityAt);
}
export function useTask(threads: Thread[] | undefined, error: boolean, retry: () => void) {
  const tasks = useMemo(() => summarize(threads ?? []), [threads]);
  const [target, select] = useState(readTarget);
  const [value, set] = useState(() => sessionStorage.getItem(key) ?? "");
  function change(name: string, next?: TaskTarget) {
    set(name);
    select(next);
    sessionStorage.setItem(key, name);
    if (next) sessionStorage.setItem(selectedKey, JSON.stringify(next));
    else sessionStorage.removeItem(selectedKey);
  }
  const current = tasks.find((t) => t.target.id === target?.id);
  const stale =
    target && (current?.target.title !== target.title || current.target.settled !== target.settled);
  const name = value.trim();
  const query = target ? "" : name.toLowerCase();
  const matches = tasks.filter((t) => t.target.title.toLowerCase().includes(query));
  const exact = matches.some((t) => t.target.title.trim().toLowerCase() === query);
  const problem = error
    ? "Couldn’t load tasks."
    : !threads
      ? "Loading tasks…"
      : stale
        ? "Task changed or was removed. Choose again or clear."
        : exact
          ? "Name taken. Choose the existing task or change the name."
          : "";
  const intent = target
    ? `${target.settled ? "Reopen task" : "Add to task"} · ${target.title}`
    : name
      ? `New task · Create new task “${name}”`
      : "New task · Generate both titles on send";
  return {
    target,
    selectParent(id: string) {
      const parent = tasks.find((t) => t.target.id === id)?.target;
      if (parent) change(parent.title, parent);
    },
    selectedThread: current?.latest,
    agent: current?.agent,
    value,
    change,
    matches,
    loading: !threads,
    name,
    problem,
    intent,
    error,
    retry,
    blocked: Boolean((name || target) && problem),
    create: !!query && !problem,
  };
}
export type TaskDraft = ReturnType<typeof useTask>;

export function TaskPicker({ draft, busy }: { draft: TaskDraft; busy: boolean }) {
  const { target, value, change, matches, name, problem, intent, error, retry, create } = draft;
  const [open, toggle] = useState(false);
  const [active, highlight] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const groups = ["Unsettled", "Settled"]
    .map((label, i) => ({ label, items: matches.filter((t) => t.target.settled === Boolean(i)) }))
    .filter((g) => g.items.length);
  const ids = groups.flatMap((g) => g.items.map((t) => t.target.id));
  if (create) ids.push("new");
  const index = ids.indexOf(active);
  const visible = open && !busy;
  const expanded = visible && !error && ids.length > 0;
  const popup = usePopup(expanded);
  useLayoutEffect(() => {
    if (expanded && active)
      document.getElementById(`task-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [expanded, active]);
  function close() {
    toggle(false);
    highlight("");
  }
  function pick(id: string) {
    const next = matches.find((t) => t.target.id === id)?.target;
    if (!next && id !== "new") return;
    change(next?.title ?? name, next);
    close();
  }
  function move(direction: number) {
    toggle(true);
    if (!ids.length) return;
    const i =
      index === -1
        ? direction > 0
          ? 0
          : ids.length - 1
        : (index + direction + ids.length) % ids.length;
    highlight(ids[i]);
  }
  const count = groups.map((g) => `${g.label} ${g.items.length}`).join(", ");
  return (
    <div className="task-input">
      <label htmlFor="draft-task">Task</label>
      <div className="task-control">
        <input
          ref={input}
          id="draft-task"
          role="combobox"
          aria-expanded={expanded}
          aria-controls="tasks"
          aria-autocomplete="list"
          aria-activedescendant={expanded && index >= 0 ? `task-${active}` : undefined}
          aria-describedby="task-intent"
          autoComplete="off"
          maxLength={120}
          disabled={busy}
          placeholder="New task · Name automatically"
          value={value}
          onFocus={(e) => {
            toggle(true);
            if (target) e.currentTarget.select();
          }}
          onClick={() => toggle(true)}
          onBlur={close}
          onChange={(e) => {
            change(e.target.value);
            highlight("");
            toggle(true);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") close();
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              move(e.key === "ArrowDown" ? 1 : -1);
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (expanded && index >= 0) pick(active);
              else close();
            }
          }}
        />
        {value && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              change("");
              highlight("");
              input.current?.focus();
            }}
          >
            Clear
          </button>
        )}
      </div>
      <small id="task-intent" role="status">
        {draft.selectedThread && <TaskBadge value={draft.selectedThread.taskBadge} />}
        {problem || intent}
        {visible && !error && !draft.loading && <span> · {count || "No matching tasks"}</span>}
      </small>
      {error && (
        <button
          type="button"
          onClick={() => {
            retry();
            input.current?.focus();
          }}
        >
          Retry tasks
        </button>
      )}
      <div
        ref={popup}
        className="task-list"
        role="listbox"
        aria-label="Tasks"
        id="tasks"
        hidden={!expanded}
        onMouseDown={(e) => e.preventDefault()}
      >
        {groups.map((g) => (
          <fieldset key={g.label} aria-label={g.label}>
            <div className="task-group">{g.label}</div>
            {g.items.map(({ target: t, latest }) => (
              <button
                type="button"
                tabIndex={-1}
                key={t.id}
                role="option"
                id={`task-${t.id}`}
                aria-selected={target?.id === t.id}
                data-active={active === t.id}
                onClick={() => pick(t.id)}
              >
                <TaskBadge value={latest.taskBadge} />
                {target?.id === t.id ? "✓ " : ""}
                {t.title}
                <small>
                  {latest.title}
                  {latest.activityAt > 0 && ` · ${new Date(latest.activityAt).toLocaleString()}`}
                </small>
              </button>
            ))}
          </fieldset>
        ))}
        {create && (
          <button
            type="button"
            tabIndex={-1}
            role="option"
            aria-selected={false}
            id="task-new"
            data-active={active === "new"}
            onClick={() => pick("new")}
          >
            ＋ Create new task “{name}”
          </button>
        )}
      </div>
    </div>
  );
}
