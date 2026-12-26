import type { PullHistory } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { CircleX, MessageSquare } from "lucide-react";
import { useRef, useState } from "react";

type Pull = PullHistory["items"][number];
type Signal = NonNullable<Pull["signals"]>[number];
export type Prepare = (prompt: string, fresh: boolean, repo: string) => boolean;
function promptFor(p: Pull, e: Signal, respond: boolean) {
  const pr = `https://github.com/${p.repo}/pull/${p.number}`;
  const link = e.url.startsWith("https://github.com/") ? e.url : pr;
  const context = `${pr} at ${p.head.slice(0, 8)} (event ${e.id}, ${link})`;
  if (respond)
    return `Draft a response to the review comment on ${context}. Show me the reply without posting it.`;
  return `Investigate and address the ${e.kind === "check" ? "failed check" : "review comment"} on ${context}. Verify locally. Do not push, post or resolve anything on GitHub.`;
}
function Action({
  pull,
  events,
  settled,
  prepare,
}: {
  pull: Pull;
  events: Signal[];
  settled: boolean;
  prepare: Prepare;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState("");
  const [error, fail] = useState("");
  const active = events.find((e) => e.id === selected) ?? events[0];
  if (!active) return null;
  const comment = active.kind === "comment";
  const title = comment ? "Review comment left" : "Checks failed";
  function choose(respond: boolean, fresh: boolean) {
    if (prepare(promptFor(pull, active, respond), fresh, pull.repo)) dialog.current?.close();
    else
      fail(
        fresh
          ? "Finish or cancel your existing new thread draft first."
          : "Finish the current draft or wait for the composer to become available.",
      );
  }
  return (
    <>
      <button
        type="button"
        className={comment ? "pr-status" : "pr-status failure"}
        onClick={() => {
          select(events[0].id);
          fail("");
          dialog.current?.showModal();
        }}
      >
        {comment ? <MessageSquare /> : <CircleX />}
        {title}
        {events.length > 1 ? ` (${events.length})` : ""} ›
      </button>
      <dialog ref={dialog} aria-label={title} className="pull-draft pr-choice">
        <small>
          {pull.repo}#{pull.number} · {pull.title}
        </small>
        <h2>{title}</h2>
        {events.length > 1 ? (
          <select
            aria-label="Choose event"
            value={active.id}
            onChange={(e) => select(e.target.value)}
          >
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label} · {new Date(e.at).toLocaleString()}
              </option>
            ))}
          </select>
        ) : (
          <small>{active.label}</small>
        )}
        {active.excerpt && <small>{active.excerpt}</small>}
        {settled && <small>Select an open thread to work there, or choose a new thread.</small>}
        {(comment ? ["Respond", "Resolve"] : ["Resolve"]).flatMap((action) =>
          [false, true].map((fresh) => (
            <Button
              key={action + fresh}
              variant="ghost"
              disabled={!fresh && settled}
              onClick={() => choose(action === "Respond", fresh)}
            >
              {action} in {fresh ? "a new" : "current"} thread
            </Button>
          )),
        )}
        <small>Opens an editable draft. Nothing is sent to GitHub.</small>
        {error && <p role="alert">{error}</p>}
        <Button variant="outline" onClick={() => dialog.current?.close()}>
          Cancel
        </Button>
      </dialog>
    </>
  );
}
export function StatusActions(props: { pull: Pull; settled: boolean; prepare: Prepare }) {
  const { signals = [], state } = props.pull;
  if (state === "Closed" || state === "Merged") return null;
  const checks = signals.filter((e) => e.kind === "check");
  const pending = checks.some((e) => e.state === "pending");
  const failed = checks.filter((e) => e.state === "failed");
  const comments = signals
    .filter((e) => e.kind === "comment" && e.state === "open")
    .sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="pr-signals">
      {pending ? (
        <small>Checks running</small>
      ) : checks.length > 0 &&
        checks.every(
          (e) => e.state === "success" || e.state === "neutral" || e.state === "skipped",
        ) ? (
        <small className="passed">✓ Checks passed</small>
      ) : null}
      <Action {...props} events={failed} />
      <Action {...props} events={comments} />
    </div>
  );
}
