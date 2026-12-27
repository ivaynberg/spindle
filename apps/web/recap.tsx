import { summarize } from "@spindle/conversation-view";
import { Button } from "@spindle/ui-primitives";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePrefs } from "./preferences";
import { dueForRecap } from "./recap-policy";
import "./recap.css";

function useReturn(id: string) {
  const key = `spindle.away.${id}`;
  const [away, setAway] = useState(() => ({
    left: Number(sessionStorage.getItem(key)),
    returned: Date.now(),
  }));
  useEffect(() => {
    sessionStorage.removeItem(key);
    function leave() {
      if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, String(Date.now()));
    }
    function resume() {
      if (document.hidden) return;
      const since = Number(sessionStorage.getItem(key));
      if (since) setAway({ left: since, returned: Date.now() });
      sessionStorage.removeItem(key);
    }
    function visibility() {
      if (document.hidden) leave();
      else resume();
    }
    window.addEventListener("blur", leave);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    return () => {
      leave();
      window.removeEventListener("blur", leave);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
    };
  }, [key]);
  return [away, setAway] as const;
}
export function ThreadRecap({
  id,
  rows,
  activityAt,
  cursor,
  ready,
  working,
  failed,
  retry,
}: {
  id: string;
  rows: Parameters<typeof summarize>[0];
  activityAt: number;
  cursor: number;
  ready: boolean;
  working: boolean;
  failed: boolean;
  retry: () => void;
}) {
  const { recap, recapMinutes } = usePrefs((s) => s.values);
  const [away, setAway] = useReturn(id);
  const summary = useMemo(() => (working ? undefined : summarize(rows)), [working, rows]);
  const [shown, show] = useState<number | "pending">();
  const panel = useRef<HTMLDivElement>(null);
  const marker = `spindle.dismissedRecap.${id}`;
  useEffect(() => {
    if (!away.left || (!ready && !failed)) return;
    setAway({ left: 0, returned: 0 });
    if (
      recap === "on" &&
      !working &&
      (summary || failed) &&
      dueForRecap(
        away,
        Number(recapMinutes),
        Math.max(activityAt, summary?.ended ?? 0),
        summary?.turn,
        localStorage.getItem(marker),
      )
    )
      show(cursor);
  }, [
    activityAt,
    away,
    ready,
    failed,
    recap,
    working,
    summary,
    recapMinutes,
    marker,
    cursor,
    setAway,
  ]);
  useEffect(() => {
    if (shown === "pending" && ready && !failed && !working) show(cursor);
  }, [shown, ready, failed, working, cursor]);
  function dismiss() {
    if (summary) localStorage.setItem(marker, String(summary.turn));
    show(undefined);
    (
      document.querySelector<HTMLElement>('textarea[aria-label="Message"]') ??
      document.getElementById("thread-title")
    )?.focus();
  }
  return (
    <>
      <button
        id="recap-thread"
        type="button"
        hidden
        onClick={() => show(ready && !working ? cursor : "pending")}
      >
        Recap this thread
      </button>
      {shown !== undefined && (
        <div
          ref={panel}
          tabIndex={-1}
          className="thread-recap"
          role="status"
          aria-label="Thread recap"
        >
          <Button variant="ghost" onClick={dismiss}>
            Dismiss
          </Button>
          {failed ? (
            <>
              <b>Recap unavailable</b>
              <p>Reconnect or reload recent messages.</p>
              <Button
                variant="outline"
                onClick={() => {
                  panel.current?.focus();
                  show("pending");
                  retry();
                }}
              >
                Retry
              </Button>
            </>
          ) : working ? (
            <b>Work in progress. Recap available when this turn finishes.</b>
          ) : !ready ? (
            <b>Loading recent messages…</b>
          ) : shown !== "pending" && shown !== cursor ? (
            <>
              <b>New activity</b> · Recap out of date.{" "}
              <Button
                variant="outline"
                onClick={() => {
                  panel.current?.focus();
                  show(cursor);
                }}
              >
                Refresh
              </Button>
            </>
          ) : !summary ? (
            <b>No messages to recap yet.</b>
          ) : (
            <>
              <b>Thread recap</b>
              <div>
                <strong>Goal</strong> {summary.goal}
              </div>
              <div>
                <strong>Latest</strong> {summary.latest}
              </div>
              <div>
                <strong>Next</strong> {summary.next}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
