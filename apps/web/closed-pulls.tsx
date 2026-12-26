import type { PullHistory, Recovery } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";

type Pull = PullHistory["items"][number];
type Props = { id: string; history: PullHistory; online: boolean };
const label = (p: Pull) => `${p.repo} #${p.number}`;
export function resolution(history: PullHistory | undefined, p: Pull) {
  const r = history?.plan?.resolutions?.find((x) => x.node === p.node);
  if (!r) return;
  const target = history?.items.find((x) => x.node === r.replacement);
  return target ? `Replaced by ${label(target)}` : "Abandoned";
}
export function ClosedPulls({ history, id, online }: Props) {
  const [watch, setWatch] = useState<{ node: string; version: number }>();
  const outcome = useRef<HTMLParagraphElement>(null);
  const changed =
    watch && history.plan?.version !== watch.version
      ? history.items.find((p) => p.node === watch.node)
      : undefined;
  const finished = !!changed;
  useEffect(() => {
    if (finished) outcome.current?.focus();
  }, [finished]);
  const plan = history.plan;
  if (!plan) return null;
  const closed = history.items.filter((p) => p.state === "Closed" && !resolution(history, p));
  const result =
    changed &&
    (resolution(history, changed) ??
      (changed.state === "Closed"
        ? "Delivery changed. Review the latest plan."
        : changed.state === "Open"
          ? "Reopened"
          : changed.state));
  return (
    <>
      <p role="status" className="recovery-outcome" tabIndex={-1} ref={outcome}>
        {changed && `${label(changed)} · ${result} · Revision ${plan.revision}`}
      </p>
      {closed.map((p, i) => (
        <RecoveryDialog
          key={`${p.node}:${plan.version}`}
          watch={(active) => setWatch(active ? { node: p.node, version: plan.version } : undefined)}
          first={!i}
          pull={p}
          plan={plan}
          history={history}
          id={id}
          online={online}
        />
      ))}
    </>
  );
}
function RecoveryDialog({
  pull,
  plan,
  history,
  id,
  online,
  first,
  watch,
}: Props & {
  watch: (active: boolean) => void;
  pull: Pull;
  plan: NonNullable<PullHistory["plan"]>;
  first: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [action, setAction] = useState<"Reopen" | "Replace" | "Abandon">();
  const [replacement, select] = useState("");
  const candidates = history.items.filter((p) => p.state === "Open" && !resolution(history, p));
  const mutation = useMutation({
    mutationFn: (decision: Recovery["decision"]) =>
      api.recoverClosed.mutate({ id, node: pull.node, version: plan.version, decision }),

    onSettled: () => queryClient.invalidateQueries(),
  });
  const check = useMutation({
    mutationFn: () => api.refreshPulls.mutate(id),
    onSuccess: () => {
      mutation.reset();
      setAction(undefined);
    },
    onSettled: () => queryClient.invalidateQueries(),
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const step =
    check.error || mutation.error ? "error" : mutation.data ? "review" : (action ?? "choose");
  useEffect(() => {
    if (step && dialog.current?.open) heading.current?.focus();
  }, [step]);
  const busy = mutation.isPending || check.isPending;
  const disabled = !online || busy;
  const preview = mutation.data;
  const target = action === "Replace" ? replacement : undefined;
  function reset() {
    mutation.reset();
    check.reset();
    setAction(undefined);
    select("");
  }
  return (
    <div className="delivery-note recovery">
      <strong>{label(pull)} closed without merging</strong>
      <p>Dependent PRs are paused. Other branches can proceed when eligible.</p>
      <Button
        id={first ? "recover-closed" : undefined}
        disabled={!online}
        onClick={() => {
          reset();
          watch(true);
          dialog.current?.showModal();
        }}
      >
        Recover PR
      </Button>
      <dialog
        ref={dialog}
        onClose={() => watch(false)}
        aria-labelledby={`recover-${pull.node}`}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2 tabIndex={-1} ref={heading} id={`recover-${pull.node}`}>
          {action ?? "Recover"} {label(pull)}
          {action === "Reopen" ? "?" : ""}
        </h2>
        <p>
          {pull.title} · {pull.head.slice(0, 8)} → {pull.target}
        </p>
        {!action ? (
          <>
            <Button onClick={() => setAction("Reopen")}>Reopen</Button>
            <Button
              variant="outline"
              disabled={plan.status !== "ready"}
              onClick={() => setAction("Replace")}
            >
              Replace
            </Button>
            <Button
              variant="outline"
              disabled={plan.status !== "ready"}
              onClick={() => setAction("Abandon")}
            >
              Abandon
            </Button>
            {plan.status !== "ready" && (
              <p>Finish dependency review in the delivery conversation to change the plan.</p>
            )}
          </>
        ) : action === "Reopen" ? (
          <>
            <p>
              Request reopening on GitHub and recheck dependencies.{" "}
              {plan.automatic
                ? "Approved automatic merges may resume. No push will run."
                : "No merge or push will run."}
            </p>
            {mutation.error ? (
              <Button disabled={disabled} onClick={() => check.mutate()}>
                Check GitHub again
              </Button>
            ) : (
              <Button
                disabled={disabled}
                onClick={() => mutation.mutate({ action: "reopen", confirmed: true })}
              >
                Reopen PR
              </Button>
            )}
          </>
        ) : (
          <>
            {action === "Replace" ? (
              <label>
                Replacement pull request
                <select
                  disabled={busy || !!preview}
                  value={replacement}
                  onChange={(e) => {
                    mutation.reset();
                    select(e.target.value);
                  }}
                >
                  <option value="">Choose a linked PR</option>
                  {candidates.map((p) => (
                    <option key={p.node} value={p.node}>
                      {label(p)} · {p.title}
                    </option>
                  ))}
                </select>
                Link other open PRs from the thread inspector first.
              </label>
            ) : (
              <p>
                Drop this requirement and its dependencies. Confirm the remaining work can ship
                without it. GitHub history and branches stay intact.
              </p>
            )}
            <p>
              <strong>Current · Revision {plan.revision}</strong>
              <br />
              {plan.savedOrder}
            </p>
            {preview ? (
              <>
                <p role="status">
                  <strong>Proposed · Revision {preview.revision}</strong>
                  <br />
                  {preview.order}
                </p>
                <p>
                  {plan.automatic
                    ? "Save this order, then approve automatic merges separately. No push will run."
                    : "Only approve if this order is correct. Approval grants no merge or push authority."}
                </p>
                <Button
                  disabled={disabled}
                  onClick={() =>
                    mutation.mutate({
                      action: "approve",
                      replacement: target,
                      revision: preview.revision,
                    })
                  }
                >
                  {plan.automatic ? "Save revision " : "Approve revision "}
                  {preview.revision}
                </Button>
              </>
            ) : (
              <Button
                disabled={disabled || target === ""}
                onClick={() => mutation.mutate({ action: "preview", replacement: target })}
              >
                Check dependencies
              </Button>
            )}
          </>
        )}
        {busy && <p role="status">Checking GitHub…</p>}
        {!online && <p role="alert">Reconnect to continue.</p>}
        {(check.error || mutation.error) && (
          <p role="alert">{(check.error ?? mutation.error)?.message}</p>
        )}
        {action && !busy && (
          <Button variant="ghost" onClick={reset}>
            Back
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={() => dialog.current?.close()}>
          {preview ? "Discard proposal" : "Cancel"}
        </Button>
      </dialog>
    </div>
  );
}
