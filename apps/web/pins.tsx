import type { PinEdit, PinTarget, Thread } from "@spindle/api-contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Pin } from "lucide-react";
import { createContext, type ReactNode, useContext } from "react";
import { api, queryClient } from "./client";
import { TaskBadge } from "./task-badge";
import { status } from "./thread-status";
import "./pins.css";

function revealError(element: HTMLDivElement | null) {
  element?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function target(t: Thread, kind: PinTarget["kind"]): PinTarget {
  return { kind, id: kind === "task" ? t.task : t.id };
}
function name(t: Thread, kind: PinTarget["kind"]) {
  return kind === "task" ? t.taskTitle : t.title;
}
const key = (p: PinTarget) => p.kind + p.id;
export function usePins(online: boolean) {
  const query = useQuery({ queryKey: ["pins"], queryFn: () => api.listPins.query() });
  const edit = useMutation({
    mutationFn: (input: PinEdit) => api.editPin.mutate(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["pins"] }),
  });
  const items = query.data ?? [];
  const pinned = new Set(items.map(key));
  const disabled = !online || !query.data || query.isError || edit.isPending;
  function save(input: PinEdit) {
    if (disabled) return;
    const origin = document.activeElement?.closest(".pin-row,[role=alert]");
    edit.mutate(input, {
      onSettled: () =>
        requestAnimationFrame(() => {
          if (document.activeElement !== document.body || !origin) return;
          const row = document.querySelector<HTMLElement>(
            `[data-pin="${key(input)}"] button:last-child`,
          );
          (row ?? document.querySelector<HTMLElement>(".attention a"))?.focus();
        }),
    });
  }
  function action(t: Thread, kind: PinTarget["kind"]) {
    const p = target(t, kind),
      on = pinned.has(key(p));
    return {
      label: (on ? "Unpin " : "Pin ") + kind,
      detail: name(t, kind),
      on,
      run: () => save({ ...p, action: on ? "unpin" : "pin" }),
    };
  }
  function command(t?: Thread, kind: PinTarget["kind"] = "thread") {
    if (!t || t.archived || disabled) return;
    return action(t, kind);
  }
  const error = query.isError ? (
    <div ref={revealError} role="alert">
      Couldn’t load pins.{" "}
      <button type="button" disabled={!online} onClick={() => query.refetch()}>
        Retry
      </button>
    </div>
  ) : edit.isError ? (
    <div ref={revealError} role="alert">
      {edit.error.message.includes("Pin order changed") ? (
        "Pin order changed. Choose the move again."
      ) : (
        <>
          Couldn’t save pins.{" "}
          <button type="button" disabled={disabled} onClick={() => save(edit.variables)}>
            Retry
          </button>
        </>
      )}{" "}
      <button type="button" onClick={() => edit.reset()}>
        Dismiss
      </button>
    </div>
  ) : null;
  const announcement = edit.isSuccess
    ? { pin: "Pinned", unpin: "Unpinned", up: "Moved up", down: "Moved down" }[
        edit.variables.action
      ]
    : "";
  return { items, action, command, error, disabled, move: save, announcement };
}
export const Pins = createContext<ReturnType<typeof usePins> | null>(null);
export function PinRow({
  t,
  kind = "thread",
  children,
  controls,
}: {
  t: Thread;
  kind?: PinTarget["kind"];
  children: ReactNode;
  controls?: ReactNode;
}) {
  const pins = useContext(Pins);
  if (!pins) return children;
  const a = pins.action(t, kind);
  const label = `${a.label} · ${a.detail}`;
  return (
    <div className="pin-row" data-pin={key(target(t, kind))}>
      {children}
      {controls}
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={a.on}
        aria-disabled={pins.disabled}
        onClick={a.run}
      >
        <Pin fill={a.on ? "currentColor" : "none"} />
      </button>
    </div>
  );
}
export function Pinned({ threads }: { threads: Thread[] }) {
  const pins = useContext(Pins);
  if (!pins) return null;
  const targets = new Map<string, Thread>();
  for (const t of threads)
    for (const kind of ["task", "thread"] as const) targets.set(key(target(t, kind)), t);
  const items = pins.items.flatMap((p) => {
    const t = targets.get(key(p));
    return t ? [{ p, t }] : [];
  });
  return (
    <>
      {pins.error}
      <span className="sr-only" role="status">
        {pins.announcement}
      </span>
      {items.length > 0 && (
        <div className="group pinned">
          <h3>
            Pinned<span>{items.length}</span>
          </h3>
          {items.map(({ p, t }, i) => {
            const title = name(t, p.kind);
            function move(action: "up" | "down", neighbor?: PinTarget) {
              if (!neighbor) return null;
              const label = `Move ${title} ${action}`;
              return (
                <button
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-disabled={pins?.disabled}
                  onClick={() => pins?.move({ ...p, action, neighbor })}
                >
                  {action === "up" ? <ArrowUp /> : <ArrowDown />}
                </button>
              );
            }
            return (
              <PinRow
                key={key(p)}
                kind={p.kind}
                t={t}
                controls={
                  <>
                    {move("up", items[i - 1]?.p)}
                    {move("down", items[i + 1]?.p)}
                  </>
                }
              >
                <Link
                  to={`/${p.kind}/${p.id}`}
                  title={title}
                  aria-label={`Pinned ${p.kind} · ${title}`}
                >
                  <TaskBadge value={t.taskBadge} />
                  <span>
                    {title}
                    <small>{p.kind === "task" ? "Task" : `Thread · ${status(t)[0]}`}</small>
                  </span>
                </Link>
              </PinRow>
            );
          })}
        </div>
      )}
    </>
  );
}
