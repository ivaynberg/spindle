import type { Thread } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api, queryClient } from "./client";

export function useArchive(
  t: Thread | undefined,
  threads: Thread[],
  online: boolean,
  threadView: boolean,
) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [owner, setOwner] = useState("");
  const mutation = useMutation({
    mutationFn: ({ id, op, value }: { id: string; op: "archive" | "reopen"; value?: string }) =>
      api.action.mutate({ id, op, value }),
    onSuccess: async () => {
      dialog.current?.close();
      await queryClient.invalidateQueries();
      document.getElementById("thread-title")?.focus();
    },
  });
  const taken = (title: string) =>
    threads.some(
      (other) =>
        !other.archived &&
        other.task !== t?.task &&
        other.taskTitle.trim().toLowerCase() === title.trim().toLowerCase(),
    );
  const enabled = t && online && !mutation.isPending;
  const archive =
    enabled && t.taskComplete && !t.archived
      ? () => mutation.mutate({ id: t.id, op: "archive" })
      : undefined;
  const reopen =
    enabled && threadView && t.settled
      ? () => {
          if (t.archived && taken(t.taskTitle)) {
            mutation.reset();
            setName(t.taskTitle);
            setOwner(t.id);
            dialog.current?.showModal();
          } else mutation.mutate({ id: t.id, op: "reopen" });
        }
      : undefined;
  const error = mutation.variables?.id === t?.id && mutation.isError && (
    <span role="alert">{mutation.error.message}</span>
  );
  return {
    archive,
    reopen,
    bar: t && (
      <>
        {t.taskComplete && (
          <div className="history-bar archive-bar">
            <span role="status">
              {t.taskTitle} · {t.archived ? "Archived" : "Completed"}
              {t.archiveAt && t.archiveAt < 8.64e15
                ? ` · Archives ${new Date(t.archiveAt).toLocaleString()}`
                : null}
            </span>
            {!t.archived ? (
              <Button variant="outline" disabled={!archive} onClick={archive}>
                Archive task
              </Button>
            ) : (
              threadView && (
                <Button variant="outline" disabled={!reopen} onClick={reopen}>
                  Reopen thread
                </Button>
              )
            )}
          </div>
        )}
        {!dialog.current?.open && error}
        {t.archived && (
          <dialog
            key={t.id}
            ref={dialog}
            aria-labelledby="archive-title"
            className="archive-name"
            onCancel={(e) => {
              if (mutation.isPending) e.preventDefault();
            }}
            onClose={() => mutation.reset()}
          >
            <h2 id="archive-title">Choose a new task name</h2>
            <p>
              Another task now uses “{t.taskTitle}”. Choose a unique name to reopen this thread. Its
              history and branches stay with it.
            </p>
            <label>
              Task name
              <input value={name} maxLength={160} onChange={(e) => setName(e.target.value)} />
            </label>
            {taken(name) && <p role="alert">Task name already in use.</p>}
            {error}
            <div>
              <Button
                variant="ghost"
                disabled={mutation.isPending}
                onClick={() => dialog.current?.close()}
              >
                Cancel
              </Button>
              <Button
                disabled={!reopen || owner !== t.id || !name.trim() || taken(name)}
                onClick={() => mutation.mutate({ id: t.id, op: "reopen", value: name.trim() })}
              >
                Reopen thread
              </Button>
            </div>
          </dialog>
        )}
      </>
    ),
  };
}
