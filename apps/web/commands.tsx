import { useMutation, useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, type RefObject, useState } from "react";
import { api } from "./client";
import "./commands.css";

export function useCommands(
  id: string | undefined,
  agent: string,
  text: string,
  setText: (text: string) => void,
  editor: RefObject<HTMLTextAreaElement | null>,
  enabled: boolean,
  allowCompact: boolean,
  paletteOpen: boolean,
) {
  const [closed, dismiss] = useState(false);
  const [selected, select] = useState("");
  const supported = Boolean(id) && agent !== "fixture";
  const open = enabled && supported && !closed && /^\/\S*$/.test(text);
  const discover = open || (paletteOpen && enabled && supported && allowCompact);
  const query = useQuery({
    queryKey: ["commands", discover ? id : null, agent],
    enabled: discover,
    queryFn: () => api.commands.query(id ?? ""),
    refetchInterval: (q) =>
      q.state.data?.loading
        ? 1000
        : agent === "codex" && !q.state.data?.failed && !q.state.error
          ? 3000
          : false,
    gcTime: 0,
  });
  const retry = useMutation({
    mutationFn: () => api.retryCommands.mutate(id ?? ""),
    onSettled: () => {
      editor.current?.focus();
      void query.refetch();
    },
  });
  const failed = query.isError || query.data?.failed;
  const loading = retry.isPending || query.isPending || query.data?.loading;
  const matches =
    failed || loading
      ? []
      : (query.data?.names.filter(
          (name) =>
            (name !== "compact" || allowCompact) &&
            name.toLowerCase().includes(text.slice(1).toLowerCase()),
        ) ?? []);
  const index = Math.max(0, matches.indexOf(selected));
  const kind = agent === "claude" ? "Command" : "Skill";
  function change(value: string) {
    dismiss(false);
    select("");
    setText(value);
  }
  function choose(name: string) {
    change(`/${name} `);
    editor.current?.focus();
  }
  function keyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open || e.nativeEvent.isComposing || e.shiftKey) return false;
    if (e.key === "Escape") dismiss(true);
    else if (e.key === "Enter") {
      if (matches[index]) choose(matches[index]);
      else if (failed && !loading) retry.mutate();
    } else if (matches.length && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      const next = (index + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
      select(matches[next]);
      document.getElementById(`command-${next}`)?.scrollIntoView({ block: "nearest" });
    } else return false;
    e.preventDefault();
    return true;
  }
  const label = agent === "claude" ? "Claude commands" : "Codex commands";
  const status = loading
    ? `Loading ${label}…`
    : failed
      ? `Couldn’t refresh ${label}.`
      : matches.length
        ? `${label} · ↑ ↓  Enter to insert · Esc to close`
        : "No matches · Esc to dismiss";
  return {
    supported,
    compact:
      discover && allowCompact && !failed && !loading && query.data?.names.includes("compact"),
    open,
    change,
    keyDown,
    active: open && matches.length ? `command-${index}` : undefined,
    menu: open && (
      <div className="command-menu">
        <div role="status">{status}</div>
        {failed && !loading && (
          <button type="button" onClick={() => retry.mutate()}>
            Retry
          </button>
        )}
        <div role="listbox" id="commands" aria-label={label}>
          {matches.map((name, i) => (
            <button
              type="button"
              key={name}
              id={`command-${i}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === index}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(name)}
            >
              <strong>/{name}</strong>
              <small>{name === "compact" ? "Compact context" : kind}</small>
            </button>
          ))}
        </div>
      </div>
    ),
  };
}
