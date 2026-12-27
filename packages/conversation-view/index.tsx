import type { project } from "@spindle/conversation";
import { Button } from "@spindle/ui-primitives";
import { ArrowDown, Clock, TriangleAlert } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { ActivityRow, announcement, Timer } from "./activity";

import { type Match, Matched } from "./match";
import { promptsFor } from "./prompts";
import { Reply } from "./reply";
import { Timeline } from "./timeline";

function atBottom(el: HTMLElement) {
  // scrollTop can be fractional while the two heights are rounded.
  return el.scrollHeight - el.scrollTop - el.clientHeight <= 1;
}

type Transcript = ReturnType<typeof project>;
export function TranscriptView({
  match,
  online,
  rows,
  working,
  cursor,
  restore,
  retryCompact,
  agent,
  canRestore,
  children,
  renderSender,
  renderAttachments,
  waiting,
  questionAlert,
}: Transcript & {
  match?: Match;
  children?: React.ReactNode;
  online: boolean;
  waiting?: string;
  questionAlert?: string;
  retryCompact?: () => void;
  restore: (text: string) => void;
  agent: string;
  canRestore: boolean;
  renderSender?: (id: string, title: string) => React.ReactNode;
  renderAttachments?: (files: { id: string; name: string; size: number }[]) => React.ReactNode;
}) {
  const article = useRef<HTMLElement>(null);
  const focusedEntry = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const previous = focusedEntry.current;
    if (!working && previous && !previous.isConnected) {
      focusedEntry.current = null;
      if (document.activeElement === document.body)
        Array.from(article.current?.querySelectorAll<HTMLButtonElement>("button.turn-time") ?? [])
          .at(-1)
          ?.focus({ preventScroll: true });
    }
  }, [working]);
  const [following, follow] = useState(true);
  useLayoutEffect(() => {
    const el = article.current;
    if (!match && el && cursor && following) el.scrollTop = el.scrollHeight;
  }, [cursor, following, match]);
  // A search hit can already be at scrollTop 0, with no scroll event.
  useLayoutEffect(() => {
    const el = article.current;
    if (match && el?.clientHeight) follow(atBottom(el));
  }, [match]);
  useLayoutEffect(() => {
    const el = article.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (!el.clientHeight) return;
      if (following) el.scrollTop = el.scrollHeight;
      else if (atBottom(el)) follow(true);
    });
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [following]);
  const prompts = promptsFor(rows);
  const latest = rows.findLast((row) => row.role === "sibling");

  const lastTurnRow = rows.findLast((row) => row.role !== "sibling");
  const lastUser = rows.findLast((row) => row.role === "user");
  return (
    <div className="relative flex min-h-0 flex-1 flex-col transcript">
      {prompts.length >= 2 && <Timeline article={article} prompts={prompts} />}
      <article
        tabIndex={-1}
        aria-label="Conversation"
        onFocusCapture={(e) => {
          focusedEntry.current = e.target.closest(".activity");
        }}
        ref={article}
        onScroll={(e) => follow(atBottom(e.currentTarget))}
      >
        <div className="flow-root">
          {rows.map((row) => {
            const target = match?.position === row.id ? match : undefined;
            if (row.role === "compaction")
              return (
                <div role="status" className="context-note" key={row.id}>
                  {row.text}
                </div>
              );
            if (row.role === "user" && row.compact)
              return working && row === lastUser && !waiting ? (
                <div role="status" className="context-note" key={row.id}>
                  {row.idle ? "Compacting context automatically…" : "Compacting context…"}
                </div>
              ) : null;
            if (row.role === "sibling")
              return (
                <Matched key={row.id} match={target}>
                  {" "}
                  <div className="sibling-message">
                    <strong>
                      {row.outgoing ? "To" : "From"}{" "}
                      {renderSender?.(row.outgoing ? row.recipient : row.sender, row.senderTitle) ??
                        row.senderTitle}
                    </strong>
                    <span className="sibling-body">{row.text}</span>
                    <small>
                      {row.label ?? "Sibling message"} ·{" "}
                      <time dateTime={new Date(row.atMs).toISOString()}>
                        {new Date(row.atMs).toLocaleTimeString([], {
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </time>
                    </small>
                  </div>
                </Matched>
              );
            if (waiting && row.role === "header" && row.active) return null;
            if (row.role === "header")
              return <Timer key={`time-${row.id}`} row={row} match={match} />;
            if (
              waiting &&
              row === lastTurnRow &&
              row.role === "activity" &&
              row.live &&
              !row.items.length
            )
              return null;
            if (row.role === "activity")
              return (
                <ActivityRow
                  key={`work-${row.id}`}
                  row={row}
                  agent={agent}
                  offline={!online || Boolean(waiting)}
                />
              );
            if (row.role === "stopped")
              return (
                <p key={row.id} role="status" className="text-sm text-[var(--muted)]">
                  {row.text}
                </p>
              );
            if (row.role === "failure")
              return (
                <div key={row.id} className="failure">
                  <p role="alert">
                    <TriangleAlert aria-hidden="true" />
                    {row.text}
                  </p>
                  {row === lastTurnRow &&
                    lastUser?.role === "user" &&
                    !lastUser.assignment &&
                    !lastUser.questionTurn && (
                      <Button
                        variant="outline"
                        disabled={lastUser.compact ? !retryCompact : !canRestore}
                        onClick={() =>
                          lastUser.compact ? retryCompact?.() : restore(lastUser.text)
                        }
                      >
                        {lastUser.compact ? "Retry" : "Review last prompt"}
                      </Button>
                    )}
                </div>
              );
            if (row.questionTurn) return null;
            if (row.assignment)
              return (
                <Matched key={row.id} match={target}>
                  <div className="assignment-notice">
                    <strong>Assignment</strong>
                    <p>{row.assignment}</p>
                  </div>
                </Matched>
              );
            return (
              <Matched key={row.id} match={target}>
                <div
                  data-prompt={row.role === "assistant" ? undefined : row.id}
                  tabIndex={row.role === "assistant" ? undefined : -1}
                  className={row.role === "steer" ? "user steer" : row.role}
                >
                  {row.role === "assistant" ? (
                    <>
                      <strong className="block mb-1 text-sm">{agent}</strong>
                      <Reply text={row.text} />
                    </>
                  ) : (
                    <>
                      {row.references?.map((label) => (
                        <small className="ref-label" key={label}>
                          @{label}
                        </small>
                      ))}
                      {row.attachments && renderAttachments?.(row.attachments)}
                      <span>{row.text}</span>
                    </>
                  )}
                </div>
              </Matched>
            );
          })}
          <div role="status" className="sr-only">
            {latest &&
              `${latest.label ?? "Sibling message"} ${latest.outgoing ? "to" : "from"} ${latest.senderTitle}. ${latest.text}`}
          </div>
          <div role="status" className={working && (!online || waiting) ? "activity" : "sr-only"}>
            {working ? (
              online ? (
                waiting ? (
                  <span className="work-line">
                    <Clock aria-hidden />
                    {waiting}
                  </span>
                ) : (
                  announcement(lastTurnRow, agent)
                )
              ) : (
                "Reconnecting…"
              )
            ) : questionAlert ||
              lastTurnRow?.role === "stopped" ||
              lastTurnRow?.role === "failure" ? (
              ""
            ) : (
              "Reply complete"
            )}
          </div>
          {questionAlert && (
            <p role="alert" className="failure">
              {questionAlert}
            </p>
          )}
          {children}
        </div>
      </article>
      <Button
        id="scroll-to-bottom"
        disabled={following}
        onClick={() => {
          const el = article.current;
          if (!el) return;
          el.scrollTop = el.scrollHeight;
          el.focus({ preventScroll: true });
          follow(true);
        }}
      >
        <ArrowDown />
        Scroll to bottom
      </Button>
    </div>
  );
}
export { summarize } from "./recap";
export { Reply } from "./reply";
