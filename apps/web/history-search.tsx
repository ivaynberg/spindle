import type { HistoryHit } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "./client";
import { TaskBadge } from "./task-badge";
import "./history-search.css";

export type Selection = HistoryHit & { query: string; offset: number };
export function HistorySearch({
  choose,
  close,
  previous,
}: {
  choose: (hit: Selection) => void;
  close: () => void;
  previous?: Selection;
}) {
  const [text, setText] = useState(previous?.query ?? "");
  const [query, setQuery] = useState(text);
  const [offset, page] = useState(previous?.offset ?? 0);
  const input = useRef<HTMLInputElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const restore = useRef(Boolean(previous));
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 180);
    return () => clearTimeout(timer);
  }, [text]);
  const result = useQuery({
    queryKey: ["historySearch", query, offset],
    enabled: !!query && query === text.trim(),
    queryFn: () => api.historySearch.query({ query, offset }),
  });
  const hits = result.data ?? [];
  useEffect(() => {
    if (!restore.current || !result.data) return;
    restore.current = false;
    selected.current?.focus();
  }, [result.data]);
  function move(next: number) {
    page(next);
    input.current?.focus();
  }
  return (
    <article
      className="history-search"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          close();
        }
        if (
          !["ArrowDown", "ArrowUp", "Enter"].includes(e.key) ||
          (e.key === "Enter" && e.target !== input.current)
        )
          return;
        const buttons = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>(".history-hit"),
        );
        const at = buttons.indexOf(e.target as HTMLButtonElement);
        e.preventDefault();
        if (e.key === "ArrowUp" && at <= 0) input.current?.focus();
        else buttons[at + (e.key === "ArrowUp" ? -1 : 1)]?.focus();
      }}
    >
      <label>
        <Search />
        <input
          type="search"
          ref={input}
          value={text}
          maxLength={200}
          placeholder="Search messages across all tasks"
          aria-label="Search messages across all tasks"
          onChange={(e) => {
            restore.current = false;
            setText(e.target.value);
            page(0);
          }}
        />
      </label>
      {!text.trim() ? (
        <small>
          Search conversations across all tasks, including settled and archived threads.
        </small>
      ) : result.fetchStatus === "paused" ? (
        <p role="status">Offline. Search will resume when you reconnect.</p>
      ) : query !== text.trim() || result.isPending ? (
        <p role="status">Searching…</p>
      ) : result.isError ? (
        <div role="alert">
          Couldn’t search history.{" "}
          <Button
            variant="outline"
            onClick={() => {
              input.current?.focus();
              void result.refetch();
            }}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <small role="status">
            {hits.length
              ? `${offset ? `${offset + 1}–` : ""}${offset + Math.min(50, hits.length)}${hits.length > 50 ? "+" : ""} ${hits.length === 1 ? "message" : "messages"} · All tasks`
              : "No matching messages. Try a shorter phrase."}
          </small>
          {hits.slice(0, 50).map((hit) => (
            <button
              type="button"
              className="history-hit"
              key={`${hit.thread}:${hit.position}`}
              ref={
                previous?.thread === hit.thread && previous.position === hit.position
                  ? selected
                  : null
              }
              onClick={() => choose({ ...hit, query, offset })}
            >
              <span>
                <strong>
                  <TaskBadge value={hit.taskBadge} />
                  {hit.taskTitle}
                </strong>
                <small>
                  {hit.archived ? "Archived · " : hit.settled ? "Settled · " : ""}
                  {hit.atMs ? new Date(hit.atMs).toLocaleDateString() : null}
                </small>
              </span>
              <small>
                {hit.title} · {hit.sender}
              </small>
              <span>
                {hit.before}
                <mark>{hit.match}</mark>
                {hit.after}
              </span>
            </button>
          ))}
          {offset > 0 && (
            <Button variant="outline" onClick={() => move(offset - 50)}>
              Previous
            </Button>
          )}
          {hits.length > 50 && (
            <Button variant="outline" onClick={() => move(offset + 50)}>
              Next
            </Button>
          )}
        </>
      )}
    </article>
  );
}
