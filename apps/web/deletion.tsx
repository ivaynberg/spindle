import type { Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { api, queryClient } from "./client";

export function useDeletion(task: string | undefined, threads: Thread[], online: boolean) {
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const [snapshot, setSnapshot] = useState<Thread[]>([]);
  const [complete, setComplete] = useState(false);
  const target = snapshot[0];
  const group = threads.filter((t) => t.task === task);
  const pending = useQuery({
    queryKey: ["cleanupPending"],
    queryFn: () => api.cleanupPending.query(),
    enabled: online,
  });
  function report(paused: boolean) {
    queryClient.setQueryData(["cleanupPending"], paused);
    setComplete(!paused);
  }
  const dismiss = useRef<HTMLButtonElement>(null);
  const retry = useMutation({
    mutationFn: () => api.retryDeletion.mutate(),
    onSuccess: (paused) => {
      report(paused);
      if (!paused) requestAnimationFrame(() => dismiss.current?.focus());
    },
  });
  const scope = useQuery({
    queryKey: ["deletionScope", target?.task],
    queryFn: () => api.deletionScope.query(target.task),
    enabled: !!target,
  });
  const remove = useMutation({
    mutationFn: () =>
      api.deleteTask.mutate({
        task: target.task,
        threads: snapshot.map((t) => t.id),
        confirmed: true,
      }),
    onSuccess: async (paused) => {
      dialog.current?.close();
      report(paused);
      for (const t of snapshot) {
        sessionStorage.removeItem(`spindle.draft.${t.id}`);
        queryClient.removeQueries({ queryKey: ["history", t.id] });
      }
      queryClient.removeQueries({ queryKey: ["historySearch"] });
      await navigate({ to: "/", replace: true });
      await queryClient.invalidateQueries({ queryKey: ["threads"] });
      document.getElementById("thread-title")?.focus();
    },
  });
  const available =
    online && group.length > 0 && !group.some((t) => t.working) && !remove.isPending;
  const ask = available
    ? () => {
        remove.reset();
        setSnapshot(group);
        dialog.current?.showModal();
      }
    : undefined;
  const same =
    group.length === snapshot.length &&
    snapshot.every((t) => group.some((g) => g.id === t.id && g.taskTitle === t.taskTitle));
  const branches = [
    ...new Set(snapshot.flatMap((t) => t.repos.map((r) => `${r.repo} · ${r.branch}`))),
  ];
  const repositories = new Set(snapshot.flatMap((t) => t.repos.map((r) => r.repo)));
  const shared =
    target &&
    threads.find((t) => t.task !== target.task && t.repos.some((r) => repositories.has(r.repo)));
  return {
    ask,
    button: (
      <Button
        variant="outline"
        className="text-red-700 [.dark_&]:text-red-300"
        disabled={!ask}
        onClick={ask}
      >
        <Trash2 />
        Delete task
      </Button>
    ),
    ui: (
      <>
        {pending.data ? (
          <div className="history-bar" role="alert">
            Task deleted. Local cleanup is incomplete. Spindle will retry on restart.
            <Button
              variant="outline"
              disabled={!online || retry.isPending}
              onClick={() => retry.mutate()}
            >
              {retry.isPending ? "Retrying…" : "Retry cleanup"}
            </Button>
            {retry.isError || retry.data
              ? "Cleanup still pending. Check repository access and retry."
              : null}
          </div>
        ) : complete ? (
          <div className="history-bar" role="status">
            Task deleted. Local cleanup complete.
            <Button
              ref={dismiss}
              variant="ghost"
              onClick={() => {
                setComplete(false);
                document.getElementById("thread-title")?.focus();
              }}
            >
              Dismiss
            </Button>
          </div>
        ) : null}
        <dialog
          className="archive-name delete-task"
          ref={dialog}
          aria-labelledby="delete-title"
          onCancel={(e) => {
            if (remove.isPending) e.preventDefault();
          }}
          onClose={() => setSnapshot([])}
        >
          <h2 id="delete-title">Delete “{target?.taskTitle}”?</h2>
          <p className="text-red-700 [.dark_&]:text-red-300">
            <strong>This permanently deletes the entire task. You can’t undo it.</strong>
          </p>
          <p>
            All history for {snapshot.length} {snapshot.length === 1 ? "thread" : "threads"},
            workspaces, uncommitted changes, saved PR details and search entries will be removed.
          </p>
          {scope.data ? (
            <p className="deletion-counts">
              <span>Documents · {scope.data.documents}</span>
              <span>Attachments · {scope.data.attachments}</span>
              <span>Tool results · {scope.data.results}</span>
            </p>
          ) : (
            <p>
              {scope.isError
                ? "Couldn’t load task details. Cancel and try again."
                : "Checking task…"}
            </p>
          )}
          {branches.length > 0 && (
            <p>
              Spindle will remove all local branches owned by this task and its private recovery
              refs. Unpublished commits may be lost.
              <br />
              Recorded checkouts · {branches.join(", ")}
            </p>
          )}
          <p>
            {shared && (
              <>
                Other tasks keep their work, including <strong>{shared.taskTitle}</strong>.{" "}
              </>
            )}
            GitHub branches and pull requests stay unchanged.
          </p>
          {remove.isError ? (
            <p role="alert">{remove.error.message}</p>
          ) : target && (!same || !available) && !remove.isPending ? (
            <p role="alert">Task changed or unavailable. Cancel and check the task again.</p>
          ) : null}
          <div>
            <Button
              variant="outline"
              disabled={remove.isPending}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </Button>
            <Button
              className="bg-red-700 text-white hover:bg-red-800"
              disabled={!same || !available || !scope.isSuccess || scope.isFetching}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Deleting…" : "Delete task permanently"}
            </Button>
          </div>
        </dialog>
      </>
    ),
  };
}
