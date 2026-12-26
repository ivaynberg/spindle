import type { Suggestion } from "@spindle/api-contracts";
import { useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { api } from "./client";

export function useReferences(
  id: string | undefined,
  text: string,
  setText: (s: string) => void,
  editor: RefObject<HTMLTextAreaElement | null>,
) {
  const key = `spindle.references.${id}`;
  const [selected, set] = useState<Suggestion[]>(() =>
    id ? JSON.parse(sessionStorage.getItem(key) ?? "[]") : [],
  );
  const tray = useRef<HTMLDivElement>(null);
  const [cursor, move] = useState(0);
  const [end, at] = useState<number | null>(null);
  const match = end === null ? null : text.slice(0, end).match(/(?:^|\s)@([^@\s]{0,256})$/u);
  const open = !!id && !!match;
  const query = match?.[1] ?? "";
  const [term, updateTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => updateTerm(query), 125);
    return () => clearTimeout(timer);
  }, [query]);
  const search = useQuery({
    queryKey: ["references", id, query],
    enabled: open && term === query,
    queryFn: () => api.references.query({ id: id ?? "", query }),
    gcTime: 0,
  });
  const options = (search.data ?? []).filter(
    (item) => !selected.some((s) => JSON.stringify(s.reference) === JSON.stringify(item.reference)),
  );
  const index = cursor < options.length ? cursor : 0;
  const full = selected.length >= 8;
  function save(items: Suggestion[]) {
    if (items.length) sessionStorage.setItem(key, JSON.stringify(items));
    else sessionStorage.removeItem(key);
    set(items);
    at(null);
    editor.current?.focus();
  }
  function choose(item: Suggestion) {
    if (end === null || full) return;
    const start = end - query.length - 1;
    save([...selected, item]);
    setText(text.slice(0, start) + text.slice(end));
    requestAnimationFrame(() => {
      editor.current?.setSelectionRange(start, start);
      if (tray.current) tray.current.scrollTop = tray.current.scrollHeight;
    });
  }
  function retry() {
    editor.current?.focus();
    void search.refetch();
  }
  function keyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open || e.nativeEvent.isComposing) return false;
    if (["ArrowLeft", "ArrowRight", "Home", "End", "Tab"].includes(e.key)) {
      at(null);
      return false;
    }
    if (e.key === "Escape") at(null);
    else if (e.key === "Enter") {
      if (search.isError) retry();
      else if (options[index]) choose(options[index]);
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && options.length) {
      const next = (index + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      move(next);
      document.getElementById(`ref-${next}`)?.scrollIntoView({ block: "nearest" });
    } else return false;
    e.preventDefault();
    return true;
  }
  const status = full
    ? "Remove a reference to add another (8 max)."
    : search.isError
      ? "Couldn’t load references. Enter to retry."
      : search.isPending
        ? "Searching…"
        : options.length
          ? "This task · ↑ ↓  Enter to add · Esc to close"
          : "No more matches in this task · Esc to close";
  return {
    selected,
    open,
    keyDown,
    change: (position: number | null) => {
      at(position);
      move(0);
    },
    clear: () => save([]),
    active: open && !full && options.length ? `ref-${index}` : undefined,
    menu: open && (
      <div className="command-menu">
        <div role="status">{status}</div>
        {search.isError && (
          <button type="button" onClick={retry}>
            Retry
          </button>
        )}
        <div role="listbox" id="references" aria-label="Task references">
          {!full &&
            options.map((item, i) => (
              <button
                type="button"
                role="option"
                tabIndex={-1}
                key={JSON.stringify(item.reference)}
                id={`ref-${i}`}
                aria-selected={i === index}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(item)}
              >
                <bdi>{item.label}</bdi>
                <small>
                  {item.reference.kind === "thread"
                    ? "Thread · shares summary + CLI details"
                    : item.reference.kind === "file"
                      ? "File"
                      : item.reference.kind === "pull"
                        ? "Pull request"
                        : "Shared document"}
                </small>
              </button>
            ))}
        </div>
      </div>
    ),
    tray: (pending: boolean, reset: () => void, error?: string) =>
      selected.length > 0 && (
        <div ref={tray} aria-live="polite" className="ref-tray">
          {selected.map((item) => {
            const missing =
              item.reference.kind === "file" && error?.startsWith(`${item.label} is unavailable.`);
            return (
              <button
                type="button"
                className="ref-label"
                key={JSON.stringify(item.reference)}
                disabled={pending}
                aria-label={`Remove ${item.label}${missing ? " · Missing" : ""}`}
                aria-invalid={missing}
                onClick={() => {
                  save(selected.filter((s) => s !== item));
                  reset();
                }}
              >
                @<bdi>{item.label}</bdi>
                {missing ? " · Missing" : ""} ×
              </button>
            );
          })}
        </div>
      ),
  };
}
