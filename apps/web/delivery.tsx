import type { DeliveryPlan } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PanelRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";
import { Readiness } from "./readiness";
import "./delivery.css";

function Order({ plan: p }: { plan: DeliveryPlan }) {
  if (p.pulls.length > 6) return null;
  const levels = p.pulls.map(() => 0);
  for (let k = 0; k < p.pulls.length; k++) {
    let change = false;
    for (const [a, b] of p.edges)
      if (levels[b] <= levels[a]) {
        levels[b] = levels[a] + 1;
        change = true;
      }
    if (!change) break;
  }
  const last = Math.max(...levels);
  if (
    !last ||
    last > 3 ||
    new Set(p.pulls.map((x) => x.number)).size !== p.pulls.length ||
    levels.some((l) => levels.filter((v) => v === l).length > 3)
  )
    return null;
  const points = levels.map((l, i) => {
    const group = levels.flatMap((x, j) => (x === l ? [j] : []));
    return { x: 30 + (180 * l) / last, y: (100 * (group.indexOf(i) + 1)) / (group.length + 1) };
  });
  return (
    <svg viewBox="0 0 240 100" className="delivery-graph" aria-hidden="true">
      {p.edges.map(([a, b]) => (
        <line
          key={`${a}-${b}`}
          x1={points[a].x}
          y1={points[a].y}
          x2={points[b].x}
          y2={points[b].y}
          stroke="var(--accent)"
        />
      ))}
      {points.map(({ x, y }, i) => (
        <g key={p.pulls[i].node}>
          <rect
            x={x - 28}
            y={y - 11}
            width="56"
            height="22"
            rx="6"
            fill="var(--bg)"
            stroke="var(--line)"
          />
          <text x={x} y={y + 4} fontSize="12" textAnchor="middle" fill="currentColor">
            #{p.pulls[i].number}
          </text>
        </g>
      ))}
    </svg>
  );
}
export function DeliveryView({
  task,
  online,
  sidebar,
  expand,
}: {
  task: string;
  online: boolean;
  sidebar?: boolean;
  expand: (open: boolean) => void;
}) {
  const {
    data: p,
    isPending,
    isError,
    refetch,
  } = useQuery({ queryKey: ["delivery", task], queryFn: () => api.delivery.query(task) });
  const [draft, setDraft] = useState<{ version: number; text: string }>();
  const answer = draft?.version === p?.version ? (draft?.text ?? "") : "";
  const end = useRef<HTMLDivElement>(null);
  const version = p?.version;
  useEffect(() => {
    if (version) end.current?.scrollIntoView({ block: "nearest" });
  }, [version]);
  const act = useMutation({
    mutationFn: (input: Parameters<typeof api.deliveryAct.mutate>[0]) =>
      api.deliveryAct.mutate(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["delivery", task] }),
    onSuccess: () => {
      setDraft(undefined);
      if (sidebar) document.getElementById("order-heading")?.focus();
    },
  });
  const disabled = !online || act.isPending;
  const error = act.isError && <div role="alert">{act.error.message}</div>;
  if (!p) {
    const message = isPending ? (
      "Loading delivery…"
    ) : isError ? (
      <Button onClick={() => void refetch()}>Retry delivery</Button>
    ) : (
      "Delivery unavailable"
    );
    return sidebar ? <aside id="inspector">{message}</aside> : <p>{message}</p>;
  }
  const ready = p.status === "ready";
  const approved = p.approved === p.revision;
  const status = ready
    ? approved
      ? "Approved"
      : p.approved
        ? "Approval expired"
        : "Needs approval"
    : {
        checking: "Checking dependencies…",
        question: "Needs your answer",
        failed: "Review failed",
        complete: "Required PRs merged",
        ready: "",
      }[p.status];
  const prerequisites = Map.groupBy(p.edges, ([, to]) => to);
  const label = (i: number) => `${p.pulls[i].repo} #${p.pulls[i].number}`;
  const review = () => {
    expand(true);
    requestAnimationFrame(() => document.getElementById("order-heading")?.focus());
  };
  if (sidebar)
    return (
      <aside id="inspector">
        <header>
          <PanelRight /> Inspector
        </header>
        <div className="delivery-plan">
          <Link to={`/task/${task}`}>← Task overview</Link>
          <h2 tabIndex={-1} id="order-heading">
            Delivery plan
          </h2>
          <div role="status">
            {p.revision > 0 && `Revision ${p.revision} · `}
            {status}
          </div>
          {ready && <Order plan={p} />}
          {!ready && p.savedOrder && (
            <div className="delivery-note">
              Saved revision {p.revision} · {p.savedOrder}
            </div>
          )}
          {p.pulls.map((pr, i) => {
            const resolved = p.resolutions?.find((r) => r.node === pr.node);
            const needs = (prerequisites.get(i) ?? []).map(([from]) => label(from));
            return (
              <div className="plan-row" key={pr.node}>
                <strong>{label(i)}</strong>
                {pr.title}
                <small>
                  {resolved ? (resolved.replacement ? "Replaced" : "Abandoned") : pr.state} ·{" "}
                  {pr.head.slice(0, 8)}
                  {ready && ` · Requires ${needs.join(", ") || "none"}`}
                </small>
                <Readiness result={p.eligibility?.[pr.node]} online={online && !isError} />
              </div>
            );
          })}
          {ready && !approved && (
            <>
              <div className="delivery-note">
                {p.automatic ? (
                  "Approval allows automatic merges in this order without further confirmation."
                ) : (
                  <>Approve all {p.edges.length} dependencies for this revision only.</>
                )}
              </div>
              <Button
                disabled={disabled}
                onClick={() =>
                  act.mutate({
                    task,
                    version: p.version,
                    action: p.automatic ? "approveAutomatic" : "approve",
                  })
                }
              >
                {p.automatic ? "Approve automatic merges · " : "Approve revision "}
                {p.revision}
              </Button>
            </>
          )}
          {p.status === "question" && (
            <Button
              onClick={() => {
                expand(false);
                requestAnimationFrame(() => document.getElementById("delivery-answer")?.focus());
              }}
            >
              View question
            </Button>
          )}
          {error}
          <small>
            {p.automatic
              ? "Automatic merges · No push authority. Change policy in Task overview."
              : "Approval leaves task policy unchanged and grants no push or merge authority."}
          </small>
        </div>
      </aside>
    );
  return (
    <article className="delivery-feed" aria-label="Delivery transcript">
      <Link to={`/task/${task}`}>← Task overview</Link>
      {p.entries.map((e) => (
        <div className={e.by === "You" ? "user" : "assistant"} key={`${e.at}-${e.by}-${e.text}`}>
          <small>
            {e.by} · {new Date(e.at).toLocaleString()}
          </small>
          {e.text}
        </div>
      ))}
      <div role="status">{status}</div>
      {p.status === "question" && (
        <div key={p.version}>
          <label htmlFor="delivery-answer">Your answer</label>
          <textarea
            id="delivery-answer"
            value={answer}
            maxLength={1000}
            onChange={(e) => setDraft({ version: p.version, text: e.target.value })}
          />
          <Button
            disabled={disabled || !answer.trim()}
            onClick={() => act.mutate({ task, version: p.version, action: "answer", answer })}
          >
            Send answer
          </Button>
        </div>
      )}
      {p.status === "failed" && (
        <Button
          disabled={disabled}
          onClick={() => act.mutate({ task, version: p.version, action: "retry" })}
        >
          Retry review
        </Button>
      )}
      {error}
      <Button variant="outline" onClick={review}>
        Review plan
      </Button>
      <div ref={end} />
    </article>
  );
}
