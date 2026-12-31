import type { Thread } from "@spindle/api-contracts";
import { lines } from "@spindle/diff-lines";
import { Button } from "@spindle/ui-primitives";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, FileCode, GitCompare, RefreshCw, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";
import { type Notice, Ownership } from "./coordination";
import { usePrefs } from "./preferences";
import "./conflicts.css";

type Match = Awaited<ReturnType<typeof api.conflicts.mutate>>["matches"][number];
function identity(m: Match | Notice) {
  return JSON.stringify([m.repo, m.path, m.first, m.second, m.line]);
}

function Patch({ text, title, visit }: { text: string; title: string; visit: () => void }) {
  return (
    <div>
      <div className="conflict-bar">
        <strong>{title}</strong>
        <Button variant="ghost" aria-label={`View thread · ${title}`} onClick={visit}>
          View thread <ArrowUpRight />
        </Button>
      </div>
      <pre>
        {lines(text)
          .slice(1)
          .map((row) => {
            const line = row.old ?? row.new;
            if (!line) return null;
            return (
              <span
                key={row.key}
                className={
                  line.text.startsWith("+") ? "add" : line.text.startsWith("-") ? "del" : ""
                }
              >
                <small>{line.line || ""}</small>
                {line.text}
                {"\n"}
              </span>
            );
          })}
      </pre>
    </div>
  );
}

function Comparison({
  match,
  threads,
  visit,
}: {
  match: Match;
  threads: Thread[];
  visit: (id: string) => void;
}) {
  const [split, toggle] = useState(() => usePrefs.getState().values.layout === "split");
  return (
    <>
      <div className="conflict-note">
        <TriangleAlert /> <strong>Possible conflict · line {match.line}</strong>
        <p>
          Both threads edited the same part of the file since their shared commit. Compare the edits
          before merging.
        </p>
      </div>
      <div className="conflict-bar">
        <small>
          {match.repo} · {match.path}
        </small>
        <div className="conflict-layout">
          {["Stacked", "Side by side"].map((label, i) => (
            <Button
              key={label}
              variant="ghost"
              aria-pressed={split === !!i}
              onClick={() => toggle(!!i)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <div className={split ? "split" : ""}>
        {[match.first, match.second].map((id, i) => (
          <Patch
            key={id}
            title={threads.find((t) => t.id === id)?.title ?? "Thread unavailable"}
            text={i ? match.right : match.left}
            visit={() => visit(id)}
          />
        ))}
      </div>
      <p className="filename">
        Compared with {match.base.slice(0, 8)} · Includes uncommitted edits. No files were changed.
      </p>
    </>
  );
}

export function useConflicts(
  active: Thread | undefined,
  threads: Thread[],
  online: boolean,
  showing: boolean,
  inbox: { enabled: boolean | undefined; notices: Notice[]; open: () => void },
  open: () => void,
  close: () => void,
  visit: (id: string) => void,
) {
  const task = active?.task;
  const peers = threads.filter((t) => t.task === task && !t.archived && !t.settled);
  const settings = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.settings.query(),
    enabled: !!task,
  });
  const enabled =
    !!task &&
    !active?.archived &&
    !active?.settled &&
    !!settings.data?.experimental.conflictPrediction;
  const coordinating = enabled && settings.data?.experimental.coordination;
  const [choice, select] = useState("");
  const query = useQuery({
    queryKey: [
      "conflicts",
      task,
      coordinating,
      peers.map((t) => [t.id, t.repos.map((r) => r.repo)]),
    ],
    queryFn: async () => {
      const result = await api.conflicts.mutate(task ?? "");
      if (coordinating) await queryClient.invalidateQueries({ queryKey: ["decisions"] });
      return result;
    },
    enabled: enabled && online,
    refetchInterval: 30000,
    gcTime: 0,
  });
  const failed = !online || query.isError;
  const matches = failed ? [] : (query.data?.matches ?? []);
  const incomplete = failed || !!query.data?.incomplete.length;
  const match = matches.find((m) => identity(m) === choice) ?? matches[0];
  const notice = match
    ? inbox.notices.find(
        (n) => n.state !== "resolved" && n.base === match.base && identity(n) === identity(match),
      )
    : inbox.notices.find((n) => n.task === task && n.state === "resolved");
  const retrying = useRef(false);
  useEffect(() => {
    if (!retrying.current || query.isFetching) return;
    retrying.current = false;
    if (document.activeElement === document.body) {
      const receipt = document.querySelector<HTMLElement>(".conflict-view [data-delivery]");
      (receipt ?? document.getElementById("conflicts-heading"))?.focus();
    }
  }, [query.isFetching]);
  const status = incomplete
    ? "Scan incomplete"
    : query.isPending
      ? "Scanning…"
      : matches.length
        ? `${matches.length} possible conflict${matches.length === 1 ? "" : "s"}`
        : "No overlaps";
  useEffect(() => {
    if (showing && !enabled) close();
  }, [showing, enabled, close]);
  useEffect(() => {
    if (showing) document.getElementById("conflicts-heading")?.focus();
  }, [showing]);
  return {
    open: enabled ? open : undefined,
    trigger: enabled && (
      <Button
        id="conflict-trigger"
        variant="outline"
        data-warning={incomplete || !!matches.length}
        onClick={open}
      >
        <GitCompare />
        {status}
      </Button>
    ),
    files: showing && (
      <>
        <header>
          <GitCompare />
          <h2 tabIndex={-1} id="conflicts-heading">
            Conflicts
          </h2>
        </header>
        <div className="review-files">
          {[...Map.groupBy(matches, (m) => m.repo)].map(([repo, items]) => (
            <div key={repo}>
              <h3>{repo}</h3>
              {items.map((m) => (
                <Button
                  key={identity(m)}
                  variant="ghost"
                  aria-pressed={match === m}
                  onClick={() => select(identity(m))}
                >
                  <FileCode />
                  {m.path} · {m.line}
                </Button>
              ))}
            </div>
          ))}
        </div>
      </>
    ),
    view: showing && (
      <section className="conflict-view">
        <header>
          <span className="truncate">{active?.taskTitle}</span>
          <Button
            className="ml-auto"
            variant="outline"
            disabled={!online || query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw />
            {query.isFetching ? "Scanning…" : incomplete ? "Retry" : "Refresh"}
          </Button>
          <Button aria-label="Close comparison" variant="ghost" size="icon" onClick={close}>
            <X />
          </Button>
        </header>
        <div className="conflict-body">
          {incomplete && (
            <div className="conflict-note" role="alert">
              <strong>Scan incomplete{!failed && ` · ${query.data?.incomplete.join(", ")}`}</strong>
              <p>
                {online
                  ? "Some edits changed during the scan or couldn’t be compared. Retry to check again."
                  : "Reconnect to compare changes."}
              </p>
            </div>
          )}
          {coordinating && !failed && query.data?.noticeFailure ? (
            <div className="conflict-note" role="alert">
              Couldn’t save notices. Retry checks both receipts without duplicating them.{" "}
              <Button
                variant="outline"
                disabled={query.isFetching}
                onClick={() => {
                  retrying.current = true;
                  void query.refetch();
                }}
              >
                Retry notices
              </Button>
            </div>
          ) : (
            coordinating &&
            notice &&
            !incomplete && (
              <Ownership
                key={notice.id}
                notice={notice}
                threads={peers}
                online={online}
                review={
                  inbox.enabled
                    ? { label: "Open Decision Inbox", open: inbox.open }
                    : { label: "Decide in thread", open: () => visit(notice.first) }
                }
              />
            )
          )}
          {match ? (
            <Comparison match={match} threads={peers} visit={visit} />
          ) : (
            !incomplete && (
              <div className="filename" role="status">
                {query.isPending
                  ? "Scanning…"
                  : "No overlapping edits found. Changes to separate files can still affect each other."}
              </div>
            )
          )}
        </div>
      </section>
    ),
  };
}
