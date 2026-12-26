import { useQuery } from "@tanstack/react-query";
import type { api } from "./client";
import "./context-usage.css";

type History = Awaited<ReturnType<typeof api.history.query>>;
export function latestUsage(entries: History) {
  const last = entries.findLast(
    ({ activity: a }) =>
      a.kind === "usage" || a.kind === "compacted" || (a.kind === "user" && !a.compact),
  )?.activity;
  return last?.kind === "usage" ? last : undefined;
}
export function ContextUsage({ id }: { id: string }) {
  // Subscribe to the transcript's cache without issuing a second history request.
  const { data: usage } = useQuery({
    queryKey: ["history", id],
    enabled: false,
    select: latestUsage,
  });
  const used = usage?.used;
  const limit = usage?.limit;
  const percent = used !== undefined && limit ? Math.round((100 * used) / limit) : undefined;
  return (
    <div className="context-usage" aria-live="polite">
      <p>
        Context{" "}
        <b>
          {used === undefined
            ? "Usage unavailable"
            : percent === undefined
              ? `${used.toLocaleString()} tokens`
              : `${percent}% used`}
        </b>
      </p>
      {used !== undefined && limit && (
        <>
          <progress aria-label="Context used" max={limit} value={Math.min(used, limit)} />
          <div>
            {used.toLocaleString()} of {limit.toLocaleString()} tokens
          </div>
        </>
      )}
    </div>
  );
}
