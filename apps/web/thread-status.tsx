import type { Thread } from "@spindle/api-contracts";
import { useEffect, useState } from "react";
export const states = ["Waiting", "Working", "Snoozed", "Settled"];
export function state(t: Thread) {
  return t.settled
    ? 3
    : t.wake > Date.now()
      ? 2
      : t.working &&
          !t.preparation?.failed &&
          !["approval", "review"].includes(t.execution?.state ?? "")
        ? 1
        : 0;
}
export function status(t: Thread) {
  if (t.archived) return ["Archived", "This task is archived"];
  const group = state(t);
  if (group === 3) return ["Settled", "Work has ended"];
  if (group === 2) return ["Snoozed", `Snoozed until ${new Date(t.wake).toLocaleString()}`];
  if (t.preparation?.failed) return ["Setup failed", "Worktree checkout failed"];
  if (t.execution?.state === "approval") return ["Needs approval", "Waiting for your permission"];
  if (t.execution?.state === "review") return ["Needs review", "Waiting for your review"];
  if (!t.working) return ["Waiting", "Ready for input"];
  if (t.execution?.stopping) return ["Stopping…", "Stopping the active turn"];
  if (t.preparation) return ["Preparing", "Preparing worktrees"];
  if (t.waitingOn) return ["Awaiting reply", `Waiting on thread · ${t.waitingOn}`];
  if (t.execution?.state === "pending" || t.execution?.state === "interrupted")
    return ["Queued", "Waiting for an agent slot"];
  return ["Working", "Elapsed time in the Working group"];
}

export function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor(s / 3600) % 24}h`;
}

function Duration({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const ms = Math.max(0, now - start);
    const unit = ms < 60000 ? 1000 : ms < 86400000 ? 60000 : 3600000;
    const timer = setTimeout(() => setNow(Date.now()), unit - (ms % unit));
    return () => clearTimeout(timer);
  }, [start, now]);
  return <> {elapsed(now - start)}</>;
}

export function ThreadStatus({
  thread,
  id,
  identity,
  focusable = false,
}: {
  thread: Thread;
  id?: string;
  identity?: string;
  focusable?: boolean;
}) {
  const [label, detail] = status(thread);
  const start =
    label === "Working" && thread.workingSince
      ? Math.max(thread.workingSince, thread.wake)
      : undefined;
  return (
    <small
      id={id}
      className="thread-status"
      data-working={label === "Working"}
      data-focus={identity ? `${identity} · ${detail}` : detail}
      title={detail}
      aria-description={detail}
      tabIndex={focusable ? 0 : undefined}
    >
      {label}
      {start !== undefined && <Duration key={start} start={start} />}
    </small>
  );
}
