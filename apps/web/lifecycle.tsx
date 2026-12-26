import type { Operation, Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { api, queryClient } from "./client";
export function Lifecycle({
  thread: t,
  review,
  reopen,
}: {
  reopen?: () => void;
  thread: Thread;
  review: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [screen, set] = useState("menu");
  const [title, change] = useState("");
  const [kind, pick] = useState<Operation>("full");
  const nav = useNavigate();
  const [attempt, retry] = useState(0);
  const preview = useQuery({
    queryKey: ["loss", t.id, attempt],
    enabled: screen === "settle",
    queryFn: () => api.preview.query(t.id),
    refetchOnWindowFocus: false,
    gcTime: 0,
    staleTime: "static",
  });
  const newer = useQuery({
    queryKey: ["newer", t.id],
    enabled: !t.settled && !t.working && t.repos.some((r) => r.restore),
    queryFn: () => api.newer.query(t.id),
  });
  const action = useMutation({
    mutationFn: ({ op, value, discard }: { op: Operation; value?: string; discard?: boolean }) =>
      api.action.mutate({ id: t.id, op, value, discard }),
    onSuccess: async (id, { op }) => {
      dialog.current?.close();
      await queryClient.invalidateQueries();
      if (
        op === "settle" &&
        location.pathname === `/thread/${t.id}` &&
        queryClient.getQueryData<Thread[]>(["threads"])?.find((row) => row.id === t.id)?.delivery
      ) {
        await nav({ to: `/task/${t.task}` });
      } else if (id) await nav({ to: `/thread/${id}` });
    },
  });
  function run(op: Operation, value?: string, discard?: boolean) {
    action.mutate({ op, value, discard });
  }
  function show(page: string) {
    if (page === "settle") retry((n) => n + 1);
    action.reset();
    set(page);
    change(page === "task" ? t.taskTitle : page === "fork" ? `Fork of ${t.title}` : t.title);
    dialog.current?.showModal();
    requestAnimationFrame(() =>
      dialog.current
        ?.querySelector<HTMLElement>(page === "settle" ? "[data-cancel]" : "input,button")
        ?.focus(),
    );
  }
  const dirty = !!preview.data?.losses.length;
  return (
    <div className="life">
      {t.settled ? (
        !t.archived && (
          <Button disabled={!reopen} onClick={reopen}>
            Reopen thread
          </Button>
        )
      ) : (
        <>
          <Button variant="outline" onClick={review}>
            Review changes
          </Button>
          <Button variant="outline" onClick={() => run("editor")}>
            Open in VS Code
          </Button>
          {newer.data?.length ? (
            <div className="notice">
              New commits in {newer.data.join(", ")}. Local changes go to the agent for
              reconciliation.
              <Button disabled={t.working} onClick={() => run("rebase")}>
                Rebase
              </Button>
            </div>
          ) : null}
        </>
      )}
      <Button variant="ghost" onClick={() => show("menu")}>
        Thread actions…
      </Button>
      {action.isError && !dialog.current?.open && <p role="alert">{action.error.message}</p>}
      <dialog
        onCancel={(e) => {
          if (action.isPending) e.preventDefault();
        }}
        ref={dialog}
        onClose={() => set("menu")}
        aria-labelledby="life-title"
      >
        <h2 id="life-title">
          {
            {
              menu: "Thread actions",
              settle: "Settle thread?",
              fork: "Fork thread",
              rename: "Rename thread",
              task: "Rename task",
            }[screen]
          }
        </h2>
        {screen === "menu" ? (
          <>
            <Button variant="ghost" onClick={() => show("rename")}>
              Rename thread
            </Button>
            <Button variant="ghost" onClick={() => show("task")}>
              Rename task
            </Button>
            {!t.settled && (
              <>
                {t.wake > Date.now() ? (
                  <Button onClick={() => run("snooze", "0")}>Wake now</Button>
                ) : (
                  [15, 60, 1440].map((m) => (
                    <Button
                      key={m}
                      variant="ghost"
                      onClick={() => run("snooze", String(Date.now() + 60000 * m))}
                    >
                      Snooze for {m === 15 ? "15 minutes" : m === 60 ? "1 hour" : "1 day"}
                    </Button>
                  ))
                )}
                <Button variant="ghost" disabled={t.working} onClick={() => show("fork")}>
                  Fork thread…
                </Button>
                <Button variant="outline" disabled={t.working} onClick={() => show("settle")}>
                  Settle thread…
                </Button>
                {t.working && <p>Wait for the turn to finish before forking or settling.</p>}
              </>
            )}
          </>
        ) : screen === "settle" ? (
          <>
            <p>The transcript stays available. Reopening restores published commits only.</p>
            {preview.isFetching ? (
              <p>Inspecting workspace…</p>
            ) : preview.isError ? (
              <p role="alert">{preview.error.message}</p>
            ) : (
              preview.data && (
                <>
                  {dirty && (
                    <>
                      <strong>These changes will be permanently discarded</strong>
                      <ul>
                        {preview.data.losses.map((loss) => (
                          <li key={loss}>{loss}</li>
                        ))}
                      </ul>
                    </>
                  )}
                  <Button
                    className={dirty ? "danger" : ""}
                    disabled={action.isPending}
                    onClick={() => run("settle", preview.data.revision, dirty)}
                  >
                    {dirty ? "Discard changes and settle" : "Settle thread"}
                  </Button>
                </>
              )
            )}
          </>
        ) : (
          <>
            <label>
              Title
              <input
                disabled={action.isPending}
                value={title}
                maxLength={120}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.nativeEvent.isComposing &&
                    title.trim() &&
                    screen !== "fork"
                  )
                    run(screen === "task" ? "task" : "rename", title);
                }}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            {screen === "fork" && (
              <fieldset disabled={action.isPending}>
                <legend>Copy the conversation and start with</legend>
                {(["full", "commits", "clean"] as const).map((k, i) => (
                  <label key={k}>
                    <input
                      type="radio"
                      name="workspace"
                      checked={kind === k}
                      onChange={() => pick(k)}
                    />
                    {
                      [
                        "Current workspace including edits",
                        "Committed changes only",
                        "Clean workspace without repositories",
                      ][i]
                    }
                  </label>
                ))}
              </fieldset>
            )}
            <Button
              disabled={!title.trim() || action.isPending}
              onClick={() =>
                run(screen === "fork" ? kind : screen === "task" ? "task" : "rename", title)
              }
            >
              {screen === "fork" ? "Create fork" : "Save"}
            </Button>
          </>
        )}
        {action.isError && <p role="alert">{action.error.message}</p>}
        <Button
          disabled={action.isPending}
          data-cancel=""
          variant="outline"
          onClick={() => dialog.current?.close()}
        >
          {screen === "settle" ? "Cancel settlement" : "Cancel"}
        </Button>
      </dialog>
    </div>
  );
}
