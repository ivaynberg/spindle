import type { Thread } from "@spindle/api-contracts";
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  ArrowDown,
  Bell,
  Command,
  GitPullRequest,
  History,
  Keyboard,
  MessageSquare,
  MessagesSquare,
  Moon,
  Pin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
} from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "./client";
import { type Flag, flags } from "./experimental";
import type { Selection } from "./history-search";
import { quickChange, useDark, usePrefs } from "./preferences";
import { binding, shortcutLabel } from "./shortcut";
import { TaskBadge } from "./task-badge";
import { ThreadStatus } from "./thread-status";
import "./palette.css";

const filters = ["All", "Threads", "Messages", "Actions"] as const;
export type PaletteState = { text: string; filter: (typeof filters)[number]; selected?: string };
export function PaletteTrigger({ open }: { open: () => void }) {
  const shortcut = usePrefs((s) => s.values.palette);
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat ||
        shortcut === "off" ||
        binding(e) !== shortcut ||
        document.querySelector("dialog[open]")
      )
        return;
      e.preventDefault();
      open();
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [shortcut, open]);
  return (
    <button type="button" className="search-trigger" onClick={open}>
      <Command />
      Commands
      {shortcut !== "off" && <kbd className="ml-auto text-xs">{shortcutLabel(shortcut)}</kbd>}
    </button>
  );
}
type Item = { id: string; icon: ReactNode; label: ReactNode; detail: ReactNode; run: () => void };
type PaletteProps = {
  pin?: { label: string; detail: string; run: () => void };
  merges: import("./manual-merge").Merges["actions"];
  openDelivery: (id: string) => void;
  openTask: (id: string) => void;
  add?: () => void;
  deleteTask?: () => void;
  archive?: () => void;
  reopen?: () => void;
  historySettings: () => void;
  stop?: () => void;
  stopDetail: string;
  initial: PaletteState;
  threads: Thread[];
  close: () => void;
  visit: (id: string, hit?: Selection, restore?: PaletteState) => void;
  history: () => void;
  notifications: () => void;
  recapSettings: () => void;
  ignoredModes: () => void;
  conflicts?: () => void;
  inbox?: () => void;
  openFlag: (flag: Flag) => void;
  idle: () => void;
  compact?: () => void;
  environment: () => void;
  settings: () => void;
  siblingPolicy?: () => void;
  pulls?: () => void;
};
function useResults(
  {
    threads,
    visit,
    pin,
    merges,
    openDelivery,
    openTask,
    add,
    history,
    notifications,
    recapSettings,
    ignoredModes,
    conflicts,
    inbox,
    openFlag,
    idle,
    compact,
    environment,
    settings,
    siblingPolicy,
    pulls,
    deleteTask,
    archive,
    reopen,
    historySettings,
    stop,
    stopDetail,
  }: PaletteProps,
  { text, filter }: PaletteState,
) {
  const dark = useDark();
  const term = text.trim(),
    needle = term.toLowerCase();
  const [query, debounce] = useState(term);
  useEffect(() => {
    const timer = setTimeout(() => debounce(term), 180);
    return () => clearTimeout(timer);
  }, [term]);
  const messages = !!term && (filter === "All" || filter === "Messages");
  const result = useQuery({
    queryKey: ["historySearch", query, 0],
    enabled: messages && query === term,
    queryFn: () => api.historySearch.query({ query, offset: 0 }),
  });
  const items: Item[] = [];
  const matches = (s: string) => s.toLowerCase().includes(needle);
  if (filter === "All") {
    for (const [task, [t]] of Map.groupBy(threads, (t) => t.task)) {
      if (matches(t.taskTitle))
        items.push({
          id: `task:${task}`,
          icon: <TaskBadge value={t.taskBadge} />,
          label: t.taskTitle,
          detail: t.archived
            ? "Archived task"
            : t.delivery
              ? "Task · Waiting for delivery"
              : "Task overview",
          run: () => openTask(task),
        });
    }
  }
  if (filter === "All" || filter === "Threads") {
    for (const t of threads)
      if (matches(t.title) || matches(t.taskTitle))
        items.push({
          id: `thread:${t.id}`,
          icon: <TaskBadge value={t.taskBadge} />,
          label: t.title,
          detail: (
            <>
              {t.taskTitle} · <ThreadStatus thread={t} />
            </>
          ),
          run: () => visit(t.id),
        });
  }
  if (filter === "All" || filter === "Actions") {
    const actions = [
      ...(conflicts
        ? [
            {
              label: "Show possible conflicts",
              detail: "Current task",
              icon: <GitPullRequest />,
              run: conflicts,
            },
          ]
        : []),
      ...(inbox
        ? [
            {
              label: "Open Decision Inbox",
              detail: "Pending questions",
              icon: <MessagesSquare />,
              run: inbox,
            },
          ]
        : []),
      ...(pin ? [{ ...pin, icon: <Pin /> }] : []),
      ...(deleteTask
        ? [
            {
              label: "Delete task…",
              detail: "Review permanent deletion",
              icon: <Trash2 />,
              run: deleteTask,
            },
          ]
        : []),
      ...(archive
        ? [{ label: "Archive task", detail: "Completed task", icon: <Archive />, run: archive }]
        : []),
      ...(reopen
        ? [{ label: "Reopen thread", detail: "Settled thread", icon: <RotateCcw />, run: reopen }]
        : []),
      {
        label: "History settings",
        detail: "Archive completed tasks",
        icon: <History />,
        run: historySettings,
      },
      {
        label: "Agent environment variables",
        detail: "Settings · Agents",
        icon: <SlidersHorizontal />,
        run: environment,
      },
      {
        label: "Claude modes to ignore",
        detail: "Settings · Agents",
        icon: <SlidersHorizontal />,
        run: ignoredModes,
      },
      ...flags.map(({ key, label }) => ({
        label,
        detail: "Settings · Experimental",
        icon: <SlidersHorizontal />,
        run: () => openFlag(key),
      })),
      {
        label: "Idle context compaction",
        detail: "Settings · Agents",
        icon: <SlidersHorizontal />,
        run: idle,
      },
      ...(compact
        ? [
            {
              label: "Compact now",
              detail: "Current thread",
              icon: <MessagesSquare />,
              run: compact,
            },
          ]
        : []),
      ...merges.map((a) => ({ ...a, icon: <GitPullRequest /> })),
      ...(stop
        ? [
            {
              label: "Stop active turn",
              detail: stopDetail,
              icon: <Square fill="currentColor" />,
              run: stop,
            },
          ]
        : []),
      { label: "Search history", detail: "All conversations", icon: <Search />, run: history },
      {
        label: "Notification preferences",
        detail: "Settings · Notifications",
        icon: <Bell />,
        run: notifications,
      },
      {
        label: "Keyboard shortcuts",
        detail: "Settings · Shortcuts",
        icon: <Keyboard />,
        run: settings,
      },
      {
        label: dark ? "Use light theme" : "Use dark theme",
        detail: "Appearance",
        icon: dark ? <Sun /> : <Moon />,
        run: () => quickChange({ theme: dark ? "light" : "dark" }),
      },
    ];
    const mode = document.getElementById("claude-mode");
    if (mode instanceof HTMLSelectElement && !mode.disabled)
      actions.push({
        label: "Change Claude mode",
        detail:
          mode.options.length > 1
            ? "Shift+Tab cycles modes in the message field"
            : "One mode available",
        icon: <SlidersHorizontal />,
        run: () => mode.focus(),
      });
    if (add)
      actions.push({
        label: "Add thread to this task",
        detail: "New thread",
        icon: <MessagesSquare />,
        run: add,
      });
    const recap = document.getElementById("recap-thread");
    if (recap instanceof HTMLButtonElement)
      actions.push({
        label: "Recap this thread",
        detail: "Current thread",
        icon: <MessageSquare />,
        run: () => recap.click(),
      });
    actions.push({
      label: "Recap on return",
      detail: "General settings",
      icon: <SlidersHorizontal />,
      run: recapSettings,
    });
    const bottom = document.getElementById("scroll-to-bottom");
    if (
      bottom instanceof HTMLButtonElement &&
      !bottom.disabled &&
      bottom.checkVisibility({ visibilityProperty: true })
    )
      actions.push({
        label: "Scroll to bottom",
        detail: "Conversation",
        icon: <ArrowDown />,
        run: () => bottom.click(),
      });
    const picker = document.getElementById("prompt-picker");
    if (
      picker instanceof HTMLButtonElement &&
      picker.parentElement?.checkVisibility({ visibilityProperty: true })
    )
      actions.push({
        label: "Jump to prompt",
        detail: "Current thread",
        icon: <MessageSquare />,
        run: () => picker.click(),
      });
    const recovery = document.getElementById("recover-closed");
    if (recovery instanceof HTMLButtonElement && !recovery.disabled)
      actions.push({
        label: "Recover closed PR",
        detail: "Task overview · Recovery",
        icon: <GitPullRequest />,
        run: () => {
          recovery.focus();
          recovery.click();
        },
      });
    if (siblingPolicy)
      actions.push({
        label: "Sibling threads permission",
        detail: "Inspector",
        icon: <MessagesSquare />,
        run: siblingPolicy,
      });
    if (pulls)
      actions.push({
        label: "Show task pull requests",
        detail: "Inspector",
        icon: <GitPullRequest />,
        run: pulls,
      });
    for (const [task, [t]] of Map.groupBy(threads, (t) => t.task))
      if (t.planStatus)
        actions.push({
          label: `Open delivery · ${t.taskTitle}`,
          detail: `Delivery · ${t.taskTitle}`,
          icon: <GitPullRequest />,
          run: () => openDelivery(task),
        });
    for (const action of actions)
      if (matches(action.label) || (action.run === notifications && matches(action.detail)))
        items.push({ ...action, id: `action:${action.label}:${action.detail}` });
  }
  let status = "";
  if (messages) {
    if (query !== term || result.isPending)
      status = result.isPaused
        ? "Offline. Search will resume on reconnect."
        : "Searching messages…";
    else if (result.isError)
      items.push({
        id: "retry",
        icon: <Search />,
        label: "Retry message search",
        detail: "History unavailable. Try again with this query.",
        run: () => void result.refetch(),
      });
    else {
      for (const hit of result.data.slice(0, 50)) {
        const id = `message:${hit.thread}:${hit.position}`;
        items.push({
          id,
          icon: <TaskBadge value={hit.taskBadge} />,
          label: (
            <>
              {hit.before}
              <mark>{hit.match}</mark>
              {hit.after}
            </>
          ),
          detail: [
            hit.taskTitle,
            hit.title,
            hit.sender,
            hit.archived ? "Archived" : hit.settled ? "Settled" : "",
          ]
            .filter(Boolean)
            .join(" · "),
          run: () =>
            visit(hit.thread, { ...hit, query, offset: 0 }, { text, filter, selected: id }),
        });
      }
      if (result.data.length > 50) status = "First 50 messages. Refine your search.";
    }
  }
  return { items, status };
}
export function Palette(props: PaletteProps) {
  const { initial } = props;
  // Chromium can restore the active element without restoring editable keyboard input.
  function close() {
    dialog.current?.close();
    const origin = document.activeElement;
    if (origin instanceof HTMLTextAreaElement || origin instanceof HTMLInputElement) {
      origin.blur();
      origin.focus({ preventScroll: true });
    }
    props.close();
  }

  const dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null);
  const [{ text, filter, selected }, set] = useState(initial);
  useLayoutEffect(() => {
    const el = dialog.current;
    el?.showModal();
    input.current?.focus();
    return () => el?.close();
  }, []);
  const { items, status } = useResults(props, { text, filter });
  const index = Math.max(
    0,
    items.findIndex((i) => i.id === selected),
  );
  const active = items[index];
  useLayoutEffect(() => {
    if (active?.id)
      document.getElementById(`choice-${index}`)?.scrollIntoView({ block: "nearest" });
  }, [index, active?.id]);
  function scope(next: PaletteState["filter"]) {
    set({ text, filter: next });
    input.current?.focus();
  }
  function run(item: Item) {
    if (item.id === "retry") input.current?.focus();
    else close();
    item.run();
  }
  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Commands"
      onCancel={close}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          e.preventDefault();
          close();
          return;
        }
        if (e.key === "Tab") {
          e.preventDefault();
          scope(
            filters[
              (filters.indexOf(filter) + (e.shiftKey ? -1 : 1) + filters.length) % filters.length
            ],
          );
          return;
        }
        if (!active) return;
        if (e.key === "Enter") {
          e.preventDefault();
          run(active);
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          set({
            text,
            filter,
            selected:
              items[(index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].id,
          });
        }
      }}
    >
      <div className="palette-field">
        <Search />
        <input
          ref={input}
          role="combobox"
          aria-label="Search commands"
          aria-expanded="true"
          aria-controls="choices"
          aria-activedescendant={active ? `choice-${index}` : undefined}
          maxLength={200}
          placeholder="Search tasks, threads, messages or actions…"
          value={text}
          onChange={(e) => set({ text: e.target.value, filter })}
        />
        <button type="button" onClick={close}>
          Esc
        </button>
      </div>
      <div className="palette-filters">
        {filters.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={filter === name}
            onClick={() => scope(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div id="choices" role="listbox" aria-label="Results">
        {items.map((item, i) => (
          <button
            key={item.id}
            id={`choice-${i}`}
            type="button"
            role="option"
            aria-selected={index === i}
            onClick={() => run(item)}
          >
            {item.icon}
            <span>
              {item.label}
              <small>{item.detail}</small>
            </span>
          </button>
        ))}
      </div>
      {!items.length && !status && (
        <p>
          {text.trim()
            ? "No matches. Try a shorter phrase or change filters."
            : "Type a phrase to search messages."}
        </p>
      )}
      <footer>
        <span>↑ ↓ Navigate　 ↵ Open　 Tab Filter</span>
        <span role="status">{status || `${items.length} results`}</span>
      </footer>
    </dialog>
  );
}
