import type { PullHistory } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";

export function MergePolicy({
  plan,
  items,
  task,
  online,
}: {
  items: PullHistory["items"];
  plan: NonNullable<PullHistory["plan"]>;
  task: string;
  online: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const act = useMutation({
    mutationFn: (action: "automatic" | "manual" | "approveAutomatic") =>
      api.deliveryAct.mutate({ task, version: plan.version, action }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["pulls"] }),
  });
  const approved = plan.approved === plan.revision && plan.status === "ready";
  const disabled = !online || act.isPending;
  const automatic = plan.automatic;
  const status = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<{ version: number; mode: "change" | "review" }>();
  const mode = request?.mode;
  const stale = request && request.version !== plan.version;
  function show(mode: "change" | "review") {
    act.reset();
    setRequest({ version: plan.version, mode });
  }
  const review = mode === "review";
  useLayoutEffect(() => {
    const element = dialog.current;
    if (mode) element?.showModal();
    return () => element?.close();
  }, [mode]);
  return (
    <div className="delivery-note merge-policy" data-plan-status={plan.status}>
      <div className="task-summary">
        <label htmlFor="merge-policy">Merges for this task</label>
        <select
          id="merge-policy"
          disabled={disabled}
          value={automatic ? "automatic" : "manual"}
          onChange={() => show("change")}
        >
          <option value="manual">Confirm each merge</option>
          <option value="automatic">Automatic</option>
        </select>
      </div>
      <div role="status" ref={status} tabIndex={-1}>
        {approved
          ? automatic
            ? "Automatic merges active"
            : "Each merge requires confirmation"
          : "Merges paused · Review the delivery plan"}
      </div>
      {automatic && !approved && plan.status === "ready" && (
        <Button disabled={disabled} onClick={() => show("review")}>
          Review plan
        </Button>
      )}
      {act.error && <p role="alert">{act.error.message}</p>}
      {mode && (
        <dialog
          className="merge-dialog"
          ref={dialog}
          onClose={() => setRequest(undefined)}
          aria-labelledby="policy-title"
        >
          {stale ? (
            <>
              <h2 id="policy-title">Delivery changed</h2>
              <p>Nothing was submitted. Close this dialog and review the latest plan.</p>
            </>
          ) : review ? (
            <>
              <h2 id="policy-title">Approve automatic merges?</h2>
              <p>
                Revision {plan.revision} · {plan.savedOrder}
              </p>
              <div>
                {items
                  .filter((p) => !plan.resolutions?.some((r) => r.node === p.node))
                  .map((p) => (
                    <p key={p.node}>
                      {p.repo} #{p.number} · {p.head.slice(0, 8)} → {p.target} · {p.state}
                    </p>
                  ))}
              </div>
              <p>
                Spindle will merge eligible PRs without further confirmation after checking the
                current head, target, protections, reviews, checks and dependencies. This never
                authorizes a push.
              </p>
            </>
          ) : (
            <>
              <h2 id="policy-title">
                {automatic ? "Stop automatic merges?" : "Allow automatic merges?"}
              </h2>
              <p>
                Changing policy clears approval. New merges stop until you approve again. Submitted
                merges may still finish.
              </p>
            </>
          )}
          <footer>
            <Button variant="outline" onClick={() => dialog.current?.close()}>
              {stale ? "Close" : "Cancel"}
            </Button>
            {!stale && (
              <Button
                disabled={disabled}
                onClick={() => {
                  dialog.current?.close();
                  status.current?.focus();
                  act.mutate(review ? "approveAutomatic" : automatic ? "manual" : "automatic");
                }}
              >
                {review
                  ? "Approve automatic merges"
                  : automatic
                    ? "Stop and clear approval"
                    : "Change policy"}
              </Button>
            )}
          </footer>
        </dialog>
      )}
    </div>
  );
}
