import type { Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUp, ArrowUpRight, Inbox } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";
import { Ownership } from "./coordination";
import "./inbox.css";

type List = Awaited<ReturnType<typeof api.listDecisions.query>>;
type Question = List["questions"][number];
type Draft = { choice?: number; text?: string };

function reviewLinks(threads: Thread[], requests: List["requests"]) {
  const links = requests.map((r) => ({ ...r, delivery: false }));
  const seen = new Set<string>();
  for (const t of threads) {
    if (t.archived) continue;
    if (t.planStatus === "question" && !seen.has(t.task)) {
      seen.add(t.task);
      links.push({
        id: t.task,
        label: "Delivery plan needs your input",
        thread: t.id,
        answer: null,
        delivery: true,
      });
    }
    if (t.execution?.state === "review" || t.execution?.state === "approval")
      links.push({
        id: String(t.execution.ticket),
        thread: t.id,
        label: t.execution.approval || "Review pending execution",
        answer: null,
        delivery: false,
      });
  }
  return links;
}

export function useInbox(
  id: string | undefined,
  threads: Thread[],
  online: boolean,
  active: boolean,
  open: () => void,
  visit: (id: string) => void,
  delivery: (task: string) => void,
) {
  const query = useQuery({
    queryKey: ["decisions", id],
    queryFn: () => api.listDecisions.query(id),
  });
  const [history, setHistory] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const enabled = query.data?.enabled;
  const all = query.data?.questions ?? [];
  const byId = new Map(threads.filter((t) => !t.archived).map((t) => [t.id, t]));
  const questions = all.filter((q) => byId.has(q.thread));
  const links = enabled
    ? reviewLinks(threads, query.data?.requests ?? []).filter((r) => byId.has(r.thread))
    : [];
  const notices = query.data?.notices ?? [];
  const disputes = enabled ? notices.filter((n) => n.state === "disputed" || n.human) : [];
  const items = [...questions, ...links, ...disputes.map((n) => ({ answer: n.owner }))];
  const pending = items.filter((q) => q.answer === null).length;
  const answered = items.length - pending;
  const [chosenId, setChosenId] = useState("");
  const chosen = disputes.find((n) => n.id === chosenId && n.human);
  const send = useMutation({
    onMutate: () => setChosenId(""),
    mutationFn: (input: { id: string; answer: string }) => api.answerDecision.mutate(input),
    onSuccess: (_, input) =>
      setDrafts((old) => {
        const copy = { ...old };
        delete copy[input.id];
        return copy;
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["decisions"] }),
  });
  function showPending() {
    setHistory(false);
    open();
  }
  const saved = send.isSuccess
    ? questions.find((q) => q.id === send.variables.id && q.answer !== null)
    : undefined;
  const receipt = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if ((saved?.id || chosen?.id) && document.activeElement === document.body)
      receipt.current?.focus();
  }, [saved?.id, chosen?.id]);
  function source(thread: string) {
    const t = byId.get(thread);
    return t?.taskTitle === t?.title ? t?.title : `${t?.taskTitle} · ${t?.title}`;
  }
  function card(q: Question, inThread = false) {
    const t = byId.get(q.thread);
    const draft = drafts[q.id] ?? {};
    const edit = (d: Draft) => setDrafts((old) => ({ ...old, [q.id]: { ...draft, ...d } }));
    const custom = !q.options.length || draft.choice === q.options.length;
    const answer = custom ? draft.text?.trim() : q.options[draft.choice ?? -1];
    const failed = send.isError && send.variables.id === q.id;
    const blocked = !online
      ? "Reconnect to send."
      : !t || t.settled
        ? "Reopen the thread to answer."
        : t.working || t.waitingOn
          ? "Wait for this turn to finish."
          : "";
    return (
      <div className="decision" key={q.id}>
        <small>
          {!inThread && `${source(q.thread)} · `}
          {new Date(q.created).toLocaleString()}
        </small>
        <h3>{q.question}</h3>
        <p>{q.context}</p>
        {q.answer !== null ? (
          <div>
            <b>Answered</b> · {q.answer}
            {!inThread && (
              <Button variant="ghost" onClick={() => visit(q.thread)}>
                View thread <ArrowUpRight />
              </Button>
            )}
          </div>
        ) : (
          <fieldset disabled={send.isPending}>
            {q.options.length > 0 && (
              <div className="decision-actions">
                {[...q.options, "Custom reply"].map((label, i) => (
                  <Button
                    key={i === q.options.length ? "custom" : `option-${label}`}
                    variant="outline"
                    aria-pressed={draft.choice === i}
                    onClick={() => edit({ choice: i })}
                  >
                    {label}
                    {q.recommended === i ? " · Recommended" : ""}
                  </Button>
                ))}
              </div>
            )}
            {custom && (
              <textarea
                aria-label={`Answer to ${q.question}`}
                placeholder="Write a reply…"
                maxLength={4000}
                value={draft.text ?? ""}
                onChange={(e) => edit({ text: e.target.value })}
              />
            )}
            {failed && (
              <p role="alert">
                Couldn’t confirm your answer. Your draft is still here. Check the thread or retry.
              </p>
            )}
            {blocked && <p role="status">{blocked}</p>}
            <div className="decision-actions">
              {!inThread && (
                <Button variant="ghost" onClick={() => visit(q.thread)}>
                  View thread <ArrowUpRight />
                </Button>
              )}
              <Button
                className="ml-auto"
                disabled={!answer || !!blocked}
                onClick={() => answer && send.mutate({ id: q.id, answer })}
              >
                {failed ? "Retry" : "Send answer"} <ArrowUp />
              </Button>
            </div>
          </fieldset>
        )}
      </div>
    );
  }
  const error = query.isError && (
    <div role="alert">
      Couldn’t load decisions.{" "}
      <Button variant="outline" onClick={() => void query.refetch()}>
        Retry
      </Button>
    </div>
  );
  return {
    enabled,
    notices,
    open: showPending,
    trigger: enabled && (
      <button type="button" aria-pressed={active} className="search-trigger" onClick={showPending}>
        <Inbox />
        Decision Inbox <span className="ml-auto">{pending}</span>
      </button>
    ),
    toggle: (
      <Button className="ml-auto" variant="ghost" onClick={() => setHistory(!history)}>
        {history ? `Pending · ${pending}` : `Answered · ${answered}`}
      </Button>
    ),
    inspector: (
      <aside id="inspector">
        <header>Inspector</header>
        <h3>Decisions</h3>
        <p>Pending · {pending}</p>
        <p>Answered · {answered}</p>
      </aside>
    ),
    list: (
      <article className="decision-list">
        {(chosen || saved) && !history && (
          <div ref={receipt} tabIndex={-1} className="decision" role="status">
            {chosen?.owner
              ? `Decision shared · ${source(chosen.owner)} owns this edit.`
              : saved && `Answer saved in ${byId.get(saved.thread)?.title}.`}
          </div>
        )}
        {error}
        {query.isPending ? "Loading decisions…" : null}
        {disputes
          .filter((n) => n.human === history)
          .map((n) => (
            <Ownership
              key={n.id}
              notice={n}
              threads={threads}
              online={online}
              onChosen={setChosenId}
            />
          ))}
        {questions.filter((q) => (q.answer !== null) === history).map((q) => card(q))}
        {links
          .filter((r) => (r.answer !== null) === history)
          .map((r) => (
            <div className="decision" key={r.id}>
              <small>{source(r.thread)}</small>
              <h3>{r.label}</h3>
              {r.answer && <p>{r.answer}</p>}
              <Button
                variant="outline"
                onClick={() => (r.delivery ? delivery(r.id) : visit(r.thread))}
              >
                {r.delivery ? "Review delivery" : "Review in thread"} <ArrowUpRight />
              </Button>
            </div>
          ))}
        {!error && query.data && !(history ? answered : pending) && (
          <div className="decision">
            {history ? "No answers yet." : "All caught up. No pending decisions."}
          </div>
        )}
      </article>
    ),
    thread: (
      <>
        {error}
        {notices
          .filter((n) => n.first === id || n.second === id)
          .map((n) => (
            <Ownership key={n.id} notice={n} threads={threads} online={online} />
          ))}
        {all.filter((q) => q.thread === id).map((q) => card(q, true))}
      </>
    ),
  };
}
