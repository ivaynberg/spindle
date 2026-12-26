import { Button } from "@spindle/ui-primitives";
import { useMutation } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { api } from "./client";

export function Recovery({
  id,
  ticket,
  online,
  canCheck,
  focusEditor,
}: {
  canCheck: boolean;
  id: string;
  ticket: number;
  online: boolean;
  focusEditor: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const guidance = useRef<HTMLParagraphElement>(null);
  const review = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useLayoutEffect(() => {
    if (confirm) guidance.current?.focus();
    else if (returning.current) review.current?.focus();
  }, [confirm]);
  const action = useMutation({
    mutationFn: (result: "check" | "complete" | "retry") =>
      api.resolveExecution.mutate({ id, ticket, result }),
    onMutate: focusEditor,
  });
  return (
    <fieldset className="notice recovery" disabled={!online || action.isPending}>
      <legend className="font-semibold">
        {confirm ? "Verify before retrying" : "Could not verify the interrupted turn"}
      </legend>
      {confirm ? (
        <>
          <p ref={guidance} id="retry-guidance" tabIndex={-1}>
            Retry sends the whole prompt again. Confirm the process stopped and had no effects.
          </p>
          <div className="flex flex-wrap gap-2 mt-2">
            <Button
              variant="outline"
              onClick={() => {
                returning.current = true;
                setConfirm(false);
              }}
            >
              Cancel
            </Button>
            <Button aria-describedby="retry-guidance" onClick={() => action.mutate("retry")}>
              I verified no effects · Retry
            </Button>
          </div>
        </>
      ) : (
        <>
          <p role="alert">
            Check saved activity, the workspace and external changes. Nothing will be retried
            automatically.
          </p>
          <div className="flex flex-wrap gap-2 mt-2">
            {canCheck && (
              <Button variant="outline" onClick={() => action.mutate("check")}>
                Check provider again
              </Button>
            )}
            <Button variant="outline" onClick={() => action.mutate("complete")}>
              I verified completion
            </Button>
            <Button ref={review} variant="outline" onClick={() => setConfirm(true)}>
              Review retry
            </Button>
          </div>
        </>
      )}
      {action.isError && (
        <p role="alert">Could not apply that decision. Check the latest state and try again.</p>
      )}
    </fieldset>
  );
}
