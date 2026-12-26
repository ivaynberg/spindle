import type { PushReview } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
export function PushAction({
  review,
  result,
  pending,
  error,
  disabled,
  publish,
}: {
  review: PushReview;
  result?: PushReview;
  pending: boolean;
  error?: string;
  disabled: boolean;
  publish: () => void;
}) {
  if (result?.status === "current")
    return <p role="status">Pushed {review.head.slice(0, 10)} to GitHub.</p>;
  if (error) return <p role="alert">{error} Check GitHub before retrying.</p>;
  const state = result?.status ?? review.status;
  if (state === "ready")
    return (
      <Button disabled={disabled || pending} onClick={publish}>
        {pending ? "Pushing…" : "Push to GitHub"}
      </Button>
    );
  const messages = {
    current: "GitHub is up to date.",
    unknown: "Push outcome unknown. Check GitHub without sending another push.",
    stale:
      "Offline or unavailable. Showing the last known GitHub comparison. Choose Reconnect to check again.",
    diverged: "GitHub diverged. Reconcile in the thread, then refresh.",
    reconciled: `Verified ${review.remote} on GitHub without replay. ${review.head !== review.remote ? "The newer shared commit has not been pushed. Refresh to review it." : ""}`,
    rejected: "The pending commit is not the GitHub head. Refresh and review before trying again.",
  };
  return <p role="status">{messages[state]}</p>;
}
