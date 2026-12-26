import type { Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, queryClient } from "./client";
import "./pulls.css";
import { Readiness } from "./readiness";
import { StatusActions } from "./signals";

function LinkPull({ id, repos, close }: { id: string; repos: string[]; close: () => void }) {
  const [repo, setRepo] = useState(repos[0]);
  const [number, setNumber] = useState("");
  const lookup = useMutation({
    mutationFn: () => api.findPull.query({ id, repo, number: Number(number) }),
  });
  const link = useMutation({
    mutationFn: (node: string) => api.linkPull.mutate({ id, repo, number: Number(number), node }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["pulls"] });
      close();
    },
  });
  const busy = lookup.isPending || link.isPending;
  const p = lookup.data;
  useEffect(() => {
    if (p) document.getElementById("confirm-link")?.focus();
    else if (lookup.isError) document.getElementById("pull-number")?.focus();
  }, [p, lookup.isError]);
  return (
    <form
      onChange={() => {
        lookup.reset();
        link.reset();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        lookup.mutate();
      }}
    >
      <label>
        Repository
        <select disabled={busy} value={repo} onChange={(e) => setRepo(e.target.value)}>
          {repos.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      <label>
        PR number
        <input
          id="pull-number"
          required
          type="number"
          min="1"
          value={number}
          disabled={busy}
          onChange={(e) => setNumber(e.target.value)}
        />
      </label>
      {p && (
        <div role="status">
          {p.repo}#{p.number} · {p.title} · {p.state}
        </div>
      )}
      {(lookup.error || link.error) && (
        <div role="alert">{(lookup.error || link.error)?.message}</div>
      )}
      <Button type="button" variant="outline" disabled={busy} onClick={close}>
        Cancel
      </Button>
      {p ? (
        <Button id="confirm-link" type="button" disabled={busy} onClick={() => link.mutate(p.node)}>
          Link to task
        </Button>
      ) : (
        <Button type="submit" disabled={busy}>
          {busy ? "Checking…" : "Look up"}
        </Button>
      )}
    </form>
  );
}
export function Pulls({
  prepare,
  thread,
  repos,
  review,
  online,
}: {
  prepare: (prompt: string, fresh: boolean, repo: string) => boolean;
  thread: Thread;
  repos: string[];
  review: (repo: string, parent: number) => void;
  online: boolean;
}) {
  const { id } = thread;
  const [link, setLink] = useState(false);
  const query = useQuery({ queryKey: ["pulls", id], queryFn: () => api.pulls.query(id) });
  const refresh = useMutation({
    mutationFn: () => api.refreshPulls.mutate(id),
    onSettled: async () => {
      await query.refetch();
      requestAnimationFrame(() => document.getElementById("pull-heading")?.focus());
    },
  });
  const { items = [], pending = [] } = query.data ?? {};
  return (
    <div className="pulls">
      <h3 tabIndex={-1} id="pull-heading">
        Pull requests · {items.length}
      </h3>
      <span className="sr-only" role="status">
        {refresh.isSuccess ? "History refreshed. " : ""}
        {items.length
          ? `${items.length} linked. Latest ${items[0].repo}#${items[0].number} ${items[0].state}`
          : ""}
      </span>
      <div className="pull-tools">
        {repos.length > 0 &&
          (link ? (
            <LinkPull
              id={id}
              repos={repos}
              close={() => {
                setLink(false);
                requestAnimationFrame(() => document.getElementById("link-existing")?.focus());
              }}
            />
          ) : (
            <Button
              id="link-existing"
              variant="outline"
              disabled={!online}
              onClick={() => setLink(true)}
            >
              Link existing…
            </Button>
          ))}
        {(items.length > 0 || pending.length > 0) && (
          <Button
            variant="outline"
            disabled={!online || refresh.isPending}
            onClick={() => refresh.mutate()}
          >
            {refresh.isPending
              ? "Checking…"
              : pending.length || refresh.error || query.data?.stale
                ? "Reconnect"
                : "Refresh"}
          </Button>
        )}
      </div>
      {query.data?.stale && !refresh.error && (
        <p role="status">GitHub unavailable. Showing saved statuses.</p>
      )}
      {pending.map((p) => (
        <p role="alert" key={p.repo + p.branch}>
          {p.repo} · {p.branch} creation unverified. Reconnect to check GitHub without creating
          again.
        </p>
      ))}
      {(refresh.error || query.error) && (
        <p role="alert">{(refresh.error || query.error)?.message}</p>
      )}
      {!online && <p>Offline · Saved history</p>}
      {!items.length && <p>{query.isPending ? "Loading…" : "No pull requests"}</p>}
      {items.map((p) => {
        const work = thread.repos.find((r) => r.repo === p.repo);
        return (
          <div className="pull-row" key={p.node}>
            <details>
              <summary>
                <strong data-state={p.state}>{p.state}</strong>
                {p.repo}#{p.number}
                <div>{p.title}</div>
                <Readiness
                  result={query.data?.eligibility?.[p.node]}
                  online={online && !query.isError}
                />
                {p.parent && (
                  <small>
                    Follow-up to {p.repo}#{p.parent}
                  </small>
                )}
              </summary>
              <code title={p.head}>
                {p.branch} → {p.target} · {p.head.slice(0, 8)}
              </code>
              {items
                .filter((child) => child.repo === p.repo && child.parent === p.number)
                .map((child) => (
                  <small key={child.node}>
                    Followed by {child.repo}#{child.number}
                  </small>
                ))}
              {p.state === "Merged" &&
                work &&
                !thread.settled &&
                !thread.preparation &&
                (work.branch === p.branch ? (
                  <small>Use a new branch for a follow-up.</small>
                ) : (
                  <Button
                    variant="outline"
                    disabled={!online}
                    onClick={() => review(p.repo, p.number)}
                  >
                    Create follow-up…
                  </Button>
                ))}
            </details>
            <StatusActions pull={p} settled={thread.settled} prepare={prepare} />
          </div>
        );
      })}
    </div>
  );
}
