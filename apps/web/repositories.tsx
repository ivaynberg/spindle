import type { Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";
import { usePopup } from "./popup";

const key = "spindle.repositories";
type Choice = string | { github: string };
const count = (n: number, source: string) => `${n} ${source} result${n === 1 ? "" : "s"}`;
const identity = (r: Choice) => (typeof r === "string" ? r : r.github);
const origin = (r: Choice) => (typeof r === "string" ? "Local" : "GitHub · Will clone");
export function useRepositories() {
  const [selected, set] = useState<Choice[]>(() => JSON.parse(sessionStorage.getItem(key) ?? "[]"));
  function change(next: Choice[]) {
    set(next);
    if (next.length) sessionStorage.setItem(key, JSON.stringify(next));
    else sessionStorage.removeItem(key);
  }
  return { selected, change };
}
export function RepositoryPicker({
  draft,
  busy,
}: {
  draft: ReturnType<typeof useRepositories>;
  busy: boolean;
}) {
  const { selected, change } = draft;
  const [open, toggle] = useState(false);
  const [query, search] = useState("");
  const [active, highlight] = useState("");
  const [notice, announce] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = chips.current;
    if (!list || !selected.length) return;
    const reveal = () => {
      if (!list.contains(document.activeElement)) list.scrollTop = list.scrollHeight;
    };
    reveal();
    const resize = new ResizeObserver(reveal);
    resize.observe(list);
    return () => resize.disconnect();
  }, [selected.length]);
  const visible = open && !busy;
  const catalog = useQuery({
    queryKey: ["localRepositories"],
    queryFn: () => api.localRepositories.query(),
    enabled: visible,
  });
  const github = useQuery({
    queryKey: ["githubRepositories"],
    queryFn: () => api.githubRepositories.query(),
    enabled: visible,
    gcTime: 0,
  });
  const locals = new Set(catalog.data);
  // A newly available local copy must never turn back into an implicit clone.
  useLayoutEffect(() => {
    if (!visible || !catalog.isSuccess) return;
    const stored = new Set(catalog.data);
    if (selected.some((r) => typeof r !== "string" && stored.has(r.github)))
      change(selected.map((r) => (stored.has(identity(r)) ? identity(r) : r)));
  }, [visible, catalog.data, catalog.isSuccess, selected, change]);
  const selectedNames = selected.map(identity);
  const filter = (repo: string) => repo.includes(query.trim().toLowerCase());
  const local = (catalog.data ?? []).filter(filter);
  const remote = (
    !catalog.isSuccess || github.isError || github.isFetching ? [] : (github.data ?? [])
  ).filter((repo) => !locals.has(repo) && filter(repo));
  const matches = [...local, ...remote];
  const expanded = visible && !catalog.isError && matches.length > 0;
  const popup = usePopup(expanded);
  const index = matches.indexOf(active);
  useLayoutEffect(() => {
    if (expanded && active)
      document.getElementById(`repo-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [expanded, active]);
  function close() {
    toggle(false);
    highlight("");
    search("");
  }
  function pick(repo: string) {
    const duplicate = selectedNames.includes(repo);
    if (!duplicate) change([...selected, locals.has(repo) ? repo : { github: repo }]);
    announce(duplicate ? `${repo} already selected` : `${repo} added`);
    highlight(repo);
    input.current?.select();
  }
  function move(direction: number) {
    toggle(true);
    if (!matches.length) return;
    highlight(
      matches[
        index < 0
          ? direction > 0
            ? 0
            : matches.length - 1
          : (index + direction + matches.length) % matches.length
      ],
    );
  }
  const status = catalog.isPending
    ? "Loading local repositories…"
    : catalog.isError
      ? "Couldn’t load local repositories."
      : [
          local.length ? count(local.length, "local") : "No matching local repositories",
          github.isFetching
            ? "Searching GitHub…"
            : github.isError
              ? "GitHub unavailable. Check your connection and gh sign-in."
              : count(remote.length, "GitHub"),
        ].join(" · ");
  return (
    <div className="task-input repo-input">
      <label htmlFor="draft-repos">
        Repositories
        {selected.length > 0 && <span aria-hidden="true"> · {selected.length} selected</span>}
      </label>
      <div>
        {selected.length > 0 && (
          <div className="repo-chips" ref={chips}>
            {selected.map((choice) => {
              const repo = identity(choice);
              return (
                <button
                  type="button"
                  key={repo}
                  disabled={busy}
                  aria-label={`Remove ${repo}`}
                  aria-description={origin(choice)}
                  onClick={() => {
                    change(selected.filter((r) => identity(r) !== repo));
                    announce(`${repo} removed`);
                    input.current?.focus();
                  }}
                >
                  <span>
                    {repo} <span className="repo-source">{origin(choice)}</span>
                  </span>
                  <X size={14} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
        <input
          id="draft-repos"
          ref={input}
          role="combobox"
          aria-expanded={expanded}
          aria-controls="repositories"
          aria-autocomplete="list"
          aria-activedescendant={expanded && index >= 0 ? `repo-${active}` : undefined}
          autoComplete="off"
          placeholder="Search repositories · Optional"
          value={query}
          disabled={busy}
          onFocus={() => toggle(true)}
          onClick={() => toggle(true)}
          onBlur={close}
          onChange={(e) => {
            search(e.target.value);
            highlight("");
            toggle(true);
            announce("");
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") close();
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              move(e.key === "ArrowDown" ? 1 : -1);
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (expanded && index >= 0) pick(active);
              else toggle(true);
            }
          }}
        />
      </div>
      <small
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={visible ? "" : "sr-only"}
      >
        <span className="sr-only">
          {notice && `${notice} · `} {selected.length} selected ·{" "}
        </span>
        {visible && status}
      </small>
      {github.isError && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            input.current?.focus();
            void github.refetch();
          }}
        >
          Retry GitHub search
        </button>
      )}
      {catalog.isError && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            input.current?.focus();
            void catalog.refetch();
          }}
        >
          Retry search
        </button>
      )}
      <div
        id="repositories"
        className="task-list"
        role="listbox"
        aria-label="Repositories"
        aria-multiselectable="true"
        ref={popup}
        hidden={!expanded}
        onMouseDown={(e) => e.preventDefault()}
      >
        {(
          [
            ["Managed local repositories", local],
            ["Trusted GitHub owners", remote],
          ] as const
        ).map(
          ([title, rows]) =>
            rows.length > 0 && (
              <fieldset key={title} aria-label={title}>
                <div className="repo-group">{title}</div>
                {rows.map((repo) => (
                  <button
                    type="button"
                    tabIndex={-1}
                    key={repo}
                    role="option"
                    id={`repo-${repo}`}
                    aria-selected={selectedNames.includes(repo)}
                    data-active={active === repo}
                    onClick={() => pick(repo)}
                  >
                    {selectedNames.includes(repo) && "✓ "}
                    {repo}{" "}
                    <span className="repo-source">
                      {locals.has(repo) ? "Local" : "GitHub · Will clone"}
                    </span>
                  </button>
                ))}
              </fieldset>
            ),
        )}
      </div>
    </div>
  );
}

export function Preparation({
  thread,
  online,
  message,
}: {
  thread: Thread;
  online: boolean;
  message?: string;
}) {
  const recover = useMutation({
    mutationFn: (input: Parameters<typeof api.recover.mutate>[0]) => api.recover.mutate(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["threads"] }),
  });
  const state = thread.preparation;
  const retry = useRef<HTMLButtonElement>(null);
  const disabled = recover.isPending || !online;
  useLayoutEffect(() => {
    if (state?.failed && !disabled && document.activeElement === document.body)
      retry.current?.focus();
  }, [state?.failed, disabled]);
  if (!state) return null;
  const { remaining, failed } = state;
  const ready = thread.repos.filter((r) => !remaining.includes(r.repo));
  const repo = remaining[0];

  return (
    <article className="preparation">
      <p className="user">{message}</p>
      <div role="status" aria-atomic="true">
        <h2>{failed ? "First message held" : "Preparing worktrees"}</h2>
        {ready.map((r) => (
          <p key={r.repo}>✓ Ready · {r.repo}</p>
        ))}
        {remaining.map((r, i) => (
          <p key={r}>
            {i ? "Queued" : failed ? "Failed" : "Preparing"} · {r}
          </p>
        ))}
      </div>
      {failed && (
        <div className="failure">
          <p>
            Couldn’t prepare {repo}.{" "}
            {state.failure === "access"
              ? "Couldn’t verify GitHub access. Check trusted owners, sign-in and repository permissions."
              : state.failure === "download"
                ? "Download failed. Check your connection and retry."
                : "Check the local default branch and disk permissions."}{" "}
            Your message waits until all remaining worktrees are ready.
          </p>
          <div className="recovery-actions">
            <Button
              ref={retry}
              disabled={disabled}
              onClick={() => recover.mutate({ id: thread.id, repo, action: "retry" })}
            >
              Retry checkout
            </Button>
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() => recover.mutate({ id: thread.id, repo, action: "remove" })}
            >
              Remove {repo} and continue
            </Button>
          </div>
          {recover.isError && (
            <p role="alert">Couldn’t update this launch. {recover.error.message}</p>
          )}
        </div>
      )}
      {!online && <p role="status">Reconnecting…</p>}
    </article>
  );
}
