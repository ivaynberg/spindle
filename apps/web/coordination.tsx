import type { Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { api, queryClient } from "./client";

export type Notice = Awaited<ReturnType<typeof api.listDecisions.query>>["notices"][number];
export function Ownership({
  notice,
  threads,
  online,
  review,
  onChosen,
}: {
  notice: Notice;
  threads: Thread[];
  online: boolean;
  onChosen?: (id: string) => void;
  review?: { label: string; open: () => void };
}) {
  const [owner, select] = useState("");
  const submit = useMutation({
    mutationFn: () => api.chooseOwner.mutate({ id: notice.id, owner }),
    onSuccess: () => onChosen?.(notice.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["decisions"] }),
  });
  const title = (id: string) => threads.find((t) => t.id === id)?.title ?? "Unavailable thread";
  const label = (id: string) =>
    title(notice.first) === title(notice.second) ? `${title(id)} · ${id.slice(0, 8)}` : title(id);
  return (
    <div className="decision">
      <small>
        {notice.repo} · {notice.path} · line {notice.line}
      </small>
      <h3>
        {notice.state === "disputed"
          ? "Which thread should own this edit?"
          : "Automatic Conflict Coordination"}
      </h3>
      <p role="status" tabIndex={-1} data-delivery={notice.id}>
        <Check className="inline" /> Notices saved to both threads
      </p>
      {notice.state === "waiting" && (
        <p>Waiting for agents to propose an owner. No new turns started.</p>
      )}
      {notice.owner && (
        <p>
          {notice.human ? "Decision shared" : "Agents agreed"} · {label(notice.owner)} owns this
          edit.
        </p>
      )}
      {notice.state === "resolved" ? (
        <p>Resolved · Verified by a new scan</p>
      ) : (
        notice.owner && <p>Waiting for a scan to verify the overlap is gone.</p>
      )}
      {notice.state === "disputed" && (
        <>
          <p>The agents proposed different owners. Your choice will be shared with both threads.</p>
          {review ? (
            <Button onClick={review.open}>{review.label}</Button>
          ) : (
            <fieldset disabled={!online || submit.isPending}>
              <div className="decision-actions">
                {[notice.first, notice.second].map((id) => (
                  <Button
                    variant="outline"
                    key={id}
                    aria-pressed={owner === id}
                    onClick={() => select(id)}
                  >
                    {label(id)}
                  </Button>
                ))}
              </div>
              <div className="decision-actions">
                <Button disabled={!owner} onClick={() => submit.mutate()}>
                  Send decision to both
                </Button>
              </div>
            </fieldset>
          )}
          {submit.isError && (
            <p role="alert">Couldn’t confirm ownership. Check the latest decision and retry.</p>
          )}
        </>
      )}
    </div>
  );
}
