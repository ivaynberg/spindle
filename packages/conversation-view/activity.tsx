import type { project } from "@spindle/conversation";
import {
  Brain,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Pencil,
  Search,
  Terminal,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { type Match, Matched } from "./match";
import { Reply } from "./reply";

type Row = ReturnType<typeof project>["rows"][number];
type Group = Extract<Row, { role: "activity" }>;
type Item = Group["items"][number];
type Call = Extract<Item, { kind: "call" }>;

export function Timer({ row, match }: { match?: Match; row: Extract<Row, { role: "header" }> }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!row.active || row.start === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [row.active, row.start]);
  const [expanded, toggle] = useState(false);
  useLayoutEffect(() => {
    if (
      match &&
      row.history.some((item) => item.kind === "commentary" && item.id === match.position)
    )
      toggle(true);
  }, [match, row.history]);
  const end = row.active ? now : row.end;
  const seconds = Math.max(0, Math.floor(((end ?? now) - (row.start ?? now)) / 1000));
  const time = seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const timed = row.start !== undefined && end !== undefined;
  if (row.active)
    return <div className="turn-time">{timed ? `Working for ${time}` : "Working…"}</div>;
  if (row.failed) return timed ? <div className="turn-time">Stopped after {time}</div> : null;
  if (!row.history.length) return null;
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <div className="turn-history">
      <button
        className="turn-time"
        type="button"
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        {timed ? `Worked for ${time}` : "Worked"} <Chevron aria-hidden />
      </button>
      {expanded && (
        <div className="work-list">
          {row.history.map((item) => {
            if (item.kind === "call") return <Entry key={item.id} item={item} />;
            return (
              <div key={item.id} className="work-line history-text">
                {item.kind === "thought" && <Brain aria-hidden />}
                {item.kind === "commentary" ? (
                  <Matched match={match?.position === item.id ? match : undefined}>
                    <Reply text={item.text} />
                  </Matched>
                ) : (
                  <span>{item.text}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const icons = { command: Terminal, read: FileText, edit: Pencil, search: Search, other: Wrench };
function label(call: Call) {
  const { status, target, name, category } = call;
  const active = status === "running";
  const verbs = {
    command: active ? "Running" : "Ran",
    read: active ? "Reading" : "Read",
    edit: active ? "Editing" : "Edited",
    search: active ? "Searching for" : "Searched for",
    other: active ? "Using" : "Used",
  };
  const subject = target || name;
  if (status === "unknown") return subject;
  if (status === "failed") return `Failed · ${subject}`;
  if (status === "declined") return `Declined · ${subject}`;
  if (status === "interrupted") return `Interrupted · ${subject}`;
  return `${verbs[category]} ${subject}`;
}
function Entry({ item }: { item: Item }) {
  const Icon = item.kind === "thought" ? Brain : icons[item.category];
  const text =
    item.kind === "thought"
      ? item.text
      : item.expired
        ? "Output expired"
        : item.result === ""
          ? "Empty output"
          : (item.result ?? (item.status === "running" ? "Pending" : "Output unavailable"));
  return (
    <details className="work-entry">
      <summary>
        <Icon aria-hidden />
        {item.kind === "thought" ? "Thought" : label(item)}
      </summary>
      {item.kind === "call" && item.input && <pre>{item.input}</pre>}
      <pre>{text}</pre>
    </details>
  );
}
function Entries({ items }: { items: Item[] }) {
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && follow.current && items.length) el.scrollTop = el.scrollHeight;
  }, [items.length]);
  return (
    <div
      className="work-list"
      ref={list}
      onScroll={(e) => {
        const el = e.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
      }}
    >
      {items.map((item) => (
        <Entry key={item.id} item={item} />
      ))}
    </div>
  );
}
function preview(row: Group, agent: string) {
  if (row.waiting) {
    const verb = {
      connecting: "Connecting to",
      resuming: "Resuming",
      starting: "Starting",
      waiting: "Waiting for",
    }[row.waiting];
    return { Icon: Clock, title: `${verb} ${agent}` };
  }
  const calls = row.items.filter((i) => i.kind === "call");
  const running = calls.findLast((c) => c.status === "running");
  const last = calls.at(-1);
  const failed = calls.filter((c) => c.status === "failed").length;
  const selected = row.live
    ? (running ??
      (row.items.at(-1)?.kind === "call" && last?.status !== "failed" ? last : undefined))
    : last;
  const title = selected ? label(selected) : row.live ? "Thinking" : "Thought";
  const count = !row.live && calls.length > 1 ? ` · ${calls.length} calls` : "";
  const failures =
    failed && (selected?.status !== "failed" || failed > 1) ? ` · ${failed} failed` : "";
  return {
    Icon: selected ? icons[selected.category] : Brain,
    title: title + count + failures,
    failed,
    declined: selected?.status === "declined",
  };
}
function observeShimmer(node: HTMLSpanElement | null) {
  if (!node || typeof IntersectionObserver === "undefined") return;
  const observer = new IntersectionObserver(([entry]) => {
    node.style.setProperty("--shimmer-state", entry.isIntersecting ? "running" : "paused");
  });
  observer.observe(node);
  return () => observer.disconnect();
}

export function ActivityRow({
  row,
  agent,
  offline,
}: {
  row: Group;
  agent: string;
  offline: boolean;
}) {
  const [expanded, toggle] = useState(false);
  const { Icon, title, failed, declined } = preview(row, agent);
  const thought =
    row.live && !expanded ? row.items.findLast((i) => i.kind === "thought") : undefined;
  const Chevron = expanded ? ChevronDown : ChevronRight;
  const animate = row.live && !offline && !declined;
  const sweep = animate && (Icon === Clock || Icon === Brain);
  const content = (
    <>
      <Icon aria-hidden />
      <span className={animate && !sweep ? "truncate live-label" : "truncate"}>{title}</span>
    </>
  );
  const body = (
    <>
      {thought && (
        <span className="work-line">
          <Brain aria-hidden />
          <span className="line-clamp-4">{thought.text}</span>
        </span>
      )}
      <span className="work-line">
        <span className="activity-status" ref={animate ? observeShimmer : undefined}>
          {content}
          {sweep && (
            <span aria-hidden="true" className="activity-sweep">
              <span className="activity-counter">
                <span className="activity-highlight">{content}</span>
              </span>
            </span>
          )}
        </span>
        {!!failed && <TriangleAlert aria-label="Tool failure" />}
        {row.items.length > 0 && <Chevron aria-hidden />}
      </span>
    </>
  );
  return (
    <div className="activity">
      {row.items.length ? (
        <button type="button" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          {body}
        </button>
      ) : (
        body
      )}
      {expanded && <Entries items={row.items} />}
    </div>
  );
}
export function announcement(row: Row | undefined, agent: string) {
  if (row?.role === "activity") return preview(row, agent).title;
  return "Reply streaming";
}
