import type { Comment, Comparison, PushReview } from "@spindle/api-contracts";
import { type Line, lines } from "@spindle/diff-lines";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";
import { usePrefs } from "./preferences";
import { PullDraft } from "./pull-draft";
import { PushAction } from "./push";

export function Review({
  id,
  close,
  online,
  settings,
  repo,
  parent,
}: {
  parent?: number;
  repo?: string;
  online: boolean;
  settings: ReactNode;
  id: string;
  close: (sent?: boolean) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const [comparison, compare] = useState<Comparison>(() =>
    repo ? "unpushed" : usePrefs.getState().values.comparison,
  );
  const [split, toggle] = useState(() => usePrefs.getState().values.layout === "split");
  const [selected, select] = useState(0);
  const [draft, edit] = useState<Comment>();
  const [batch, save] = useState<(Comment & { key: string })[]>([]);
  const [revision, pin] = useState("");
  const dirty = !!draft || !!batch.length;
  useBlocker({
    shouldBlockFn: () => dirty && !confirm("Discard review drafts?"),
    enableBeforeUnload: dirty,
  });
  const pull = parent !== undefined;
  const queryKey = ["review", id, comparison, repo, pull];
  const data = useQuery({
    queryKey,
    queryFn: async (): Promise<PushReview | Awaited<ReturnType<typeof api.review.query>>> =>
      repo ? api.publication.query({ id, repo, pull }) : api.review.query({ id, comparison }),
    staleTime: "static",
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const publication = data.data && "status" in data.data ? data.data : undefined;
  const push = useMutation({
    mutationFn: (token: string) =>
      api.push.mutate({ id, repo: repo ?? "", confirmed: true, token }),
    retry: false,
  });
  useEffect(() => {
    if (push.isError || push.data?.status === "unknown") refresh.current?.focus();
  }, [push.isError, push.data]);
  const comparisons = data.data && "comparisons" in data.data ? data.data.comparisons : [];
  const cached = comparisons.some((c) => c.stale);
  const reconnect = useMutation({
    mutationFn: async () => {
      if (!publication) {
        const fresh = await api.review.query({ id, comparison });
        if (fresh.comparisons.some((c) => c.stale))
          throw Error("Still offline. Check your connection and retry.");
        if (fresh.revision !== revision)
          throw Error("Review changed. Copy your notes, remove drafts and refresh.");
        queryClient.setQueryData(queryKey, fresh);
        return;
      }
      const fresh = await api.publication.query({ id, repo: publication.repo, pull });
      if (fresh.status === "stale") throw Error("Still offline. Try reconnecting again.");
      if (fresh.revision !== revision)
        throw Error("Review changed. Copy your comments, remove them and refresh.");
      queryClient.setQueryData(queryKey, fresh);
    },
  });
  const stale = publication?.status === "stale" || cached;
  const files = data.data?.files ?? [];
  const file = files[selected] ?? files[0];
  const send = useMutation({
    mutationFn: (comments: Comment[]) =>
      api.comments.mutate({ id, comparison, revision, comments, publication: repo, pull }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["threads"] });
      close(true);
    },
  });
  function cell(l?: Line) {
    if (!l) return <span />;
    if (!file) return null;
    return (
      <button
        type="button"
        className={
          !l.line ? "" : l.text.startsWith("+") ? "add" : l.text.startsWith("-") ? "del" : ""
        }
        disabled={
          !l.line ||
          !!draft ||
          (!!repo &&
            batch.some((c) => c.path === file.path && c.side === l.side && c.line === l.line)) ||
          push.isPending ||
          !!push.data ||
          push.isError ||
          publication?.status === "unknown" ||
          (send.isError && comparison === "unpushed") ||
          reconnect.isPending ||
          data.isFetching ||
          send.isPending ||
          batch.length >= 50
        }
        onClick={() => {
          if (!dirty) pin(data.data?.revision ?? "");
          if (repo) {
            save([
              ...batch,
              {
                repo,
                path: file.path,
                line: l.line,
                side: l.side,
                text: "",
                key: crypto.randomUUID(),
              },
            ]);
            return;
          }
          edit({ repo: file.repo, path: file.path, line: l.line, side: l.side, text: "" });
        }}
      >
        <span>{l.line || ""}</span>
        {l.text}
      </button>
    );
  }
  const rows = file ? lines(file.patch, split) : [];
  return (
    <main className="review">
      <nav>
        <header>
          <h2 ref={heading} tabIndex={-1}>
            {pull ? "Review PR" : repo ? "Review push" : "Changed files"}
          </h2>
        </header>
        <div className="review-files">
          {[...Map.groupBy(files, (f) => f.repo)].map(([repo, items]) => (
            <div key={repo}>
              <h3>{repo}</h3>
              {items.map((f) => (
                <Button
                  key={f.path}
                  variant={file === f ? "outline" : "ghost"}
                  onClick={() => select(files.indexOf(f))}
                >
                  {f.path}
                </Button>
              ))}
            </div>
          ))}
        </div>
        {settings}{" "}
      </nav>
      <section>
        <header>
          <select
            aria-label="Comparison"
            disabled={!!repo || dirty}
            value={comparison}
            onChange={(e) => {
              select(0);
              compare(e.target.value as Comparison);
            }}
          >
            {Object.entries({
              unpushed: "Unpushed",
              uncommitted: "Uncommitted",
              all: "All changes",
              turn: "Last turn",
            }).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {["Stacked", "Side by side"].map((name, i) => (
            <Button
              key={name}
              aria-pressed={split === Boolean(i)}
              variant={split === Boolean(i) ? "default" : "ghost"}
              onClick={() => toggle(!!i)}
            >
              {name}
            </Button>
          ))}
          <Button
            variant="outline"
            ref={refresh}
            disabled={(dirty && !stale) || push.isPending || data.isFetching || reconnect.isPending}
            onClick={() => {
              if (dirty && stale) {
                reconnect.mutate();
                return;
              }
              reconnect.reset();
              select(0);
              send.reset();
              push.reset();
              void data.refetch();
            }}
          >
            {stale
              ? "Reconnect"
              : push.isError || push.data?.status === "unknown" || publication?.status === "unknown"
                ? "Check GitHub"
                : "Refresh"}
          </Button>
          <Button
            variant="ghost"
            className="ml-auto"
            disabled={send.isPending || push.isPending}
            onClick={() => {
              if ((!draft && !batch.length) || confirm("Discard review drafts?")) close();
            }}
          >
            Close review
          </Button>
        </header>
        {comparisons.length > 0 && (
          <div className="baselines">
            {comparisons.map((c) => (
              <div key={c.repo} className="push-review">
                <div>
                  <strong>
                    {c.repo} · {c.branch}
                  </strong>
                  <small>
                    {c.remote ? "GitHub head" : `Merge base with ${c.target}`} {c.base.slice(0, 10)}{" "}
                    → Local {c.head.slice(0, 10)}
                  </small>
                  <details>
                    <summary aria-label={`Commit details for ${c.repo}`}>Commit details</summary>
                    <code>Baseline {c.base}</code>
                    <code>Local {c.head}</code>
                  </details>
                </div>
                {c.stale && (
                  <p role="alert">
                    Stale GitHub data · Showing the last known{" "}
                    {c.remote ? "GitHub head" : "target merge base"}. Check the branch and your
                    connection, then retry.
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
        {cached && (
          <p className="tracking-status" role="status">
            Stale GitHub data · Reconnect before sending comments.
          </p>
        )}
        {dirty && comparisons.length > 0 && (
          <small className="tracking-status" role="status">
            Review pinned to this revision
          </small>
        )}
        {dirty && !repo && reconnect.isError && (
          <p className="tracking-status" role="alert">
            {reconnect.error.message}
          </p>
        )}
        {publication && (
          <div className="push-review">
            <div>
              <strong>
                {publication.repo} · {publication.branch}
              </strong>
              <small>
                {publication.remote && (!pull || stale || publication.status === "unknown")
                  ? "GitHub head"
                  : `Merge base with ${publication.target}`}{" "}
                {publication.base.slice(0, 10)} → {publication.head.slice(0, 10)}
              </small>
              <small>
                github.com/{publication.repo}/refs/heads/{publication.branch}
              </small>
              <small>Shared commit</small>
              <code>{publication.head}</code>
              <small>
                {dirty
                  ? "Send comments to the thread agent. GitHub stays unchanged."
                  : "Shared commit only · Uncommitted edits stay local"}
              </small>
            </div>
            {dirty && stale && (
              <p role="alert">
                {reconnect.error?.message ??
                  "Stale GitHub comparison. Reconnect to send your review."}
              </p>
            )}
            {dirty ? (
              <Button
                disabled={stale || !online || send.isPending || batch.some((c) => !c.text.trim())}
                onClick={() => send.mutate(batch)}
              >
                Send review ({batch.length})
              </Button>
            ) : pull &&
              publication.head === publication.base &&
              ["ready", "current"].includes(publication.status) ? (
              <p role="status">
                No changes against {publication.target}. Publish a new commit to Spindle first.
              </p>
            ) : pull && ["ready", "current"].includes(publication.status) ? (
              <PullDraft
                key={publication.revision}
                id={id}
                review={publication}
                parent={parent || undefined}
                disabled={!online || data.isFetching || data.isError}
                close={close}
              />
            ) : (
              <PushAction
                review={publication}
                result={push.data}
                disabled={!online || data.isFetching || data.isError}
                pending={push.isPending}
                error={push.error?.message}
                publish={() => push.mutate(publication.token)}
              />
            )}
          </div>
        )}
        {data.isPending ? (
          "Loading changes…"
        ) : data.isError ? (
          <p role="alert">
            {repo
              ? data.error.message
              : comparison === "unpushed"
                ? "Unable to verify GitHub tracking. Check trusted organizations, gh sign-in and connectivity, then refresh. Other comparisons remain available."
                : "Unable to read changes. Check the checkout and retry."}
          </p>
        ) : !file ? (
          <p className="hint">
            {publication?.status === "diverged"
              ? "Comparison unavailable until the branches are reconciled."
              : "No changes in this comparison."}
          </p>
        ) : (
          <>
            <p className="filename">
              {file.repo} / {file.path} ·{" "}
              {(
                publication?.head ??
                comparisons.find((c) => c.repo === file.repo)?.head ??
                data.data.revision
              ).slice(0, 10)}{" "}
              · {push.data || push.isError ? "Reviewed snapshot" : "Select a line to comment"}
            </p>
            <div className="patch" key={file.repo + file.path}>
              {rows.map((row) => (
                <Fragment key={row.key}>
                  <div className={split && row.new?.line !== 0 ? "split" : ""}>
                    {split && row.new?.line !== 0 ? (
                      <>
                        {cell(row.old)}
                        {cell(row.new)}
                      </>
                    ) : (
                      cell(row.new ?? row.old)
                    )}
                  </div>
                  {publication &&
                    batch
                      .filter((c) => c.path === file.path && row[c.side]?.line === c.line)
                      .map((c) => (
                        <InlineFeedback
                          key={c.key}
                          text={c.text}
                          disabled={send.isPending}
                          update={(text) =>
                            save(batch.map((item) => (item === c ? { ...item, text } : item)))
                          }
                          remove={() => save(batch.filter((item) => item !== c))}
                        />
                      ))}
                </Fragment>
              ))}
            </div>
          </>
        )}
        <div className="comments">
          {draft && (
            <>
              <label>
                {draft.repo} / {draft.path} · {draft.side} line {draft.line}
                <textarea
                  ref={(node) => {
                    if (node && document.activeElement !== node) node.focus();
                  }}
                  disabled={send.isPending}
                  aria-label="Line comment"
                  value={draft.text}
                  maxLength={4000}
                  onChange={(e) => edit({ ...draft, text: e.target.value })}
                />
              </label>
              <Button
                disabled={!draft.text.trim() || send.isPending}
                onClick={() => {
                  save([...batch, { ...draft, key: crypto.randomUUID() }]);
                  edit(undefined);
                }}
              >
                Save draft
              </Button>
              {!repo && (
                <Button
                  disabled={
                    cached || send.isError || !draft.text.trim() || !!batch.length || send.isPending
                  }
                  onClick={() => send.mutate([draft])}
                >
                  Send now
                </Button>
              )}
              <Button disabled={send.isPending} variant="ghost" onClick={() => edit(undefined)}>
                Cancel
              </Button>
            </>
          )}
          {batch
            .filter((c) => !repo || c.path !== file?.path)
            .map((c) => (
              <p key={c.key}>
                {c.repo} / {c.path} · {c.side} line {c.line} {c.text}
                <Button
                  disabled={send.isPending}
                  variant="ghost"
                  onClick={() => save(batch.filter((x) => x !== c))}
                >
                  Remove
                </Button>
              </p>
            ))}
          {!repo && batch.length > 0 && (
            <Button
              disabled={cached || send.isError || !!draft || send.isPending}
              onClick={() => send.mutate(batch)}
            >
              Send review ({batch.length})
            </Button>
          )}
          {send.isError && (
            <p role="alert">
              {send.error.message} Copy your notes, cancel the open comment, remove drafts, then
              refresh.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}

function InlineFeedback({
  text,
  disabled,
  update,
  remove,
}: {
  text: string;
  disabled: boolean;
  update: (text: string) => void;
  remove: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  return (
    <div className="line-feedback">
      <textarea
        ref={input}
        aria-label="Line comment"
        placeholder="Ask the agent to change this line…"
        value={text}
        maxLength={4000}
        disabled={disabled}
        onChange={(e) => update(e.target.value)}
      />
      <Button variant="ghost" disabled={disabled} onClick={remove}>
        Remove
      </Button>
    </div>
  );
}
