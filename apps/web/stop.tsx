import type { Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation } from "@tanstack/react-query";
import { Square } from "lucide-react";
import { useEffect } from "react";
import { api, queryClient } from "./client";
import { usePrefs } from "./preferences";
import { binding, shortcutLabel } from "./shortcut";

export function useStop(thread: Thread | undefined, online: boolean) {
  const shortcut = usePrefs((s) => s.values.stopTurn);
  const request = useMutation({
    mutationFn: (target: { id: string; ticket: number }) => api.stopTurn.mutate(target),
    onSettled: () => queryClient.invalidateQueries(),
  });
  const execution = thread?.execution;
  const target =
    thread && execution?.state === "running"
      ? { id: thread.id, ticket: execution.ticket }
      : undefined;
  const current = target && request.variables?.ticket === target.ticket;
  const stopping = execution?.stopping || (current && request.isPending);
  const run = online && target && !stopping ? () => request.mutate(target) : undefined;
  const label = shortcut === "off" ? "" : shortcutLabel(shortcut);
  useEffect(() => {
    if (!run || shortcut === "off") return;
    function handle(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        e.keyCode === 229 ||
        binding(e) !== shortcut
      )
        return;
      if (
        document.querySelector(
          'dialog[open], [role="menu"], [role="listbox"], [aria-expanded="true"][aria-haspopup], .queue-edit, .dragging',
        ) ||
        e.target instanceof HTMLSelectElement
      )
        return;
      e.preventDefault();
      run?.();
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [run, shortcut]);
  return {
    run,
    label,
    stopping,
    error:
      current && request.isError ? (
        <p role="alert">Couldn’t confirm the stop. Check the turn and try again.</p>
      ) : null,
    button: target ? (
      <Button
        variant="outline"
        disabled={!run}
        onClick={run}
        title={label ? `Stop active turn · ${label}` : "Stop active turn"}
      >
        <Square fill="currentColor" aria-hidden="true" />
        {stopping ? "Stopping…" : "Stop"}
      </Button>
    ) : null,
  };
}
