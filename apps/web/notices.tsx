import type { Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { api } from "./client";
import { type AlertEvent, channels, claim, inputs } from "./notification-events";
import { permission, useWarning } from "./notification-settings";
import { usePrefs } from "./preferences";

const seen = new Set<string>();
const useQueue = create<{ items: AlertEvent[] }>(() => ({ items: [] }));
function dismiss() {
  useQueue.setState((s) => ({ items: s.items.slice(1) }));
}
async function dispatch(event: AlertEvent) {
  if (seen.has(event.id)) return;
  seen.add(event.id);
  try {
    if (!(await claim(event.id))) return;
  } catch {
    // The page-local claim still prevents repeats if browser storage fails.
  }
  const { app, system } = channels(
    event.type,
    usePrefs.getState().values,
    permission() === "granted",
  );
  if (app) useQueue.setState((s) => ({ items: [...s.items, event] }));
  if (system) {
    try {
      new Notification("Spindle", { body: event.text });
    } catch {
      useWarning.setState({
        message: "Could not show a macOS alert. Check notification permissions.",
      });
    }
  }
}

export function Notices({ threads }: { threads?: Thread[] }) {
  const [hidden, hide] = useState(document.hidden);
  useEffect(() => {
    function update() {
      hide(document.hidden);
      if (permission() === "granted") useWarning.setState({ message: "" });
    }
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
    };
  }, []);
  const first = useQueue((s) => s.items[0]);
  const warning = useWarning((s) => s.message);
  useEffect(() => {
    let busy = false,
      ended = false;
    async function receive() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        while (!ended && !document.hidden) {
          const next = await api.takeNotice.mutate();
          if (!next || ended || document.hidden) return;
          await dispatch({
            id: JSON.stringify(["pr", next.repo, next.number, next.identity]),
            type: next.kind === "comment" ? "comment" : "ci",
            text: `${next.repo}#${next.number} · ${next.label}`,
          });
          await api.acknowledgeNotice.mutate(next.token);
        }
      } catch {
        /* A lost acknowledgement leaves the lease retryable. */
      } finally {
        busy = false;
      }
    }
    void receive();
    const retry = setInterval(receive, 16000);
    window.addEventListener("spindle-pulls", receive);
    document.addEventListener("visibilitychange", receive);
    return () => {
      ended = true;
      clearInterval(retry);
      window.removeEventListener("spindle-pulls", receive);
      document.removeEventListener("visibilitychange", receive);
    };
  }, []);
  useEffect(() => {
    if (!document.hidden && !hidden && threads)
      for (const event of inputs(threads)) void dispatch(event);
  }, [threads, hidden]);

  useEffect(() => {
    if (!first || hidden) return;
    const timeout = setTimeout(dismiss, 10000);
    return () => clearTimeout(timeout);
  }, [first, hidden]);
  if (hidden || (!warning && !first)) return null;
  return (
    <div className="pr-toast" role="status">
      {first?.text ?? warning}
      <Button
        variant="ghost"
        aria-label="Dismiss notification"
        onClick={() => (first ? dismiss() : useWarning.setState({ message: "" }))}
      >
        <X />
      </Button>
    </div>
  );
}
