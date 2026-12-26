import type { QueueState } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, GripVertical, Pencil, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";
import { dragFollowup } from "./queue-drag";
import "./queue.css";

function focusEditor(node: HTMLTextAreaElement | null) {
  node?.focus();
}
type Item = QueueState["items"][number];
export function useQueue(id: string | undefined, owner: number, online: boolean) {
  const key = ["queue", id, owner];
  const query = useQuery({
    queryKey: key,
    enabled: Boolean(id && owner),
    queryFn: () => api.queue.query(id ?? ""),
  });
  const state = query.data?.owner === owner ? query.data : undefined;
  const [edit, setEdit] = useState<{ item: Item; revision: number; owner: number }>();
  const resume = useMutation({
    mutationFn: (current: QueueState) =>
      api.resumeQueue.mutate({ id: id ?? "", revision: current.revision }),
    onSettled: () => queryClient.invalidateQueries(),
  });
  const write = useMutation({
    mutationFn: (next: QueueState) => api.replaceQueue.mutate({ id: id ?? "", state: next }),
    onSuccess: async (result) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, result);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["queue", id] }),
  });
  const steering = useMutation({
    mutationFn: ({ owner, revision, item }: { owner: number; revision: number; item: string }) =>
      api.steer.mutate({ id: id ?? "", owner, revision, item }),
    onSettled: () => queryClient.invalidateQueries(),
  });
  useEffect(() => {
    if (steering.status === "success" || steering.status === "error") {
      focus(steering.data === false ? steering.variables.item : undefined, "steer");
    }
  }, [steering.status, steering.data, steering.variables]);
  const adding = useRef<{ steer: boolean; owner: number } | null>(null);
  const reserved = state?.items.find((item) => item.steering);
  const pending = write.isPending || steering.isPending;
  const disabled =
    !online ||
    !state ||
    query.isError ||
    pending ||
    resume.isPending ||
    Boolean(reserved && !state.held);
  const available = state?.canSteer && !state.held && !reserved;
  const newest = available
    ? state.items.reduce<Item | undefined>(
        (last, item) => (!last || (item.added ?? 0) >= (last.added ?? 0) ? item : last),
        undefined,
      )
    : undefined;
  function steer(item: Item) {
    if (available && !disabled && !edit)
      steering.mutate({ owner, revision: state.revision, item: item.id });
  }
  const attempt = steering.variables;
  const feedback =
    attempt?.owner === owner &&
    state &&
    state.revision <= attempt.revision + 2 &&
    !steering.isPending
      ? steering.error
        ? "Could not confirm delivery. Check the conversation and queue."
        : steering.data
          ? "Sent to the current turn."
          : "Codex declined this message. Still queued for the next turn."
      : undefined;
  function change(items: Item[], done: () => void) {
    if (!disabled && state) write.mutate({ ...state, items }, { onSuccess: done });
  }
  function add(text: string, done: () => void) {
    if (disabled || !state) return;
    steering.reset();
    const item = { id: crypto.randomUUID(), text };
    const request = { steer: false, owner };
    adding.current = request;
    write.mutate(
      { ...state, items: [...state.items, item] },
      {
        onSuccess(result) {
          done();
          if (request.steer && result.canSteer)
            steering.mutate({ owner, revision: result.revision, item: item.id });
        },
        onSettled() {
          adding.current = null;
        },
      },
    );
  }
  return {
    state,
    edit,
    setEdit,
    resume: () => {
      if (state && !disabled) resume.mutate(state);
    },
    announcement: state?.items.length
      ? `Next turn. ${state.items.map((item, i) => `${i + 1}. ${item.text.slice(0, 60)}`).join(" ")}`
      : "",
    change,
    add,
    disabled,
    pending,
    available,
    steer,
    feedback,
    reserved,
    steerNumber: newest && !disabled && !edit ? state.items.indexOf(newest) + 1 : 0,
    enter(empty: boolean) {
      if (adding.current?.owner === owner && online && available) {
        adding.current.steer = true;
        return true;
      }
      if (!empty || !newest) return false;
      steer(newest);
      return true;
    },
    error:
      resume.variables?.owner === owner &&
      resume.variables.revision === state?.revision &&
      resume.error
        ? resume.error.message
        : write.variables?.owner === owner && write.variables.held === Boolean(state?.held)
          ? write.error?.message
          : undefined,
    loadingFailed: query.isError,
    retry: query.refetch,
  };
}

function focus(id?: string, action = "edit") {
  requestAnimationFrame(() => {
    const button = id ? document.getElementById(`${action}-${id}`) : null;
    const target = button?.matches(":enabled")
      ? button
      : document.querySelector<HTMLTextAreaElement>("section form > textarea");
    target?.focus();
  });
}
export function Followups({
  queue,
  working,
}: {
  working: boolean;
  queue: ReturnType<typeof useQueue>;
}) {
  const { state, edit, setEdit, change, disabled } = queue;
  const items = state?.items ?? [];
  const stale =
    edit && (edit.owner !== state?.owner || (!queue.pending && edit.revision !== state.revision));
  function cancel() {
    setEdit(undefined);
    focus(edit && items.some((row) => row.id === edit.item.id) ? edit.item.id : undefined);
  }
  function save() {
    if (!edit || stale || !edit.item.text.trim()) return;
    change(
      items.map((row) => (row.id === edit.item.id ? edit.item : row)),
      cancel,
    );
  }
  const editor = edit && (
    <div className="queue-edit">
      <textarea
        ref={focusEditor}
        aria-label="Edit queued message"
        maxLength={32000}
        value={edit.item.text}
        readOnly={disabled && !stale}
        onChange={(e) => setEdit({ ...edit, item: { ...edit.item, text: e.target.value } })}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            save();
          }
        }}
      />
      {stale && <p role="alert">The queue changed. Copy your unsaved edit before closing.</p>}
      <Button disabled={disabled || stale || !edit.item.text.trim()} onClick={save}>
        Save
      </Button>
      <Button variant="outline" disabled={queue.pending} onClick={cancel}>
        Cancel
      </Button>
    </div>
  );
  return (
    <>
      <div role="status" className="sr-only">
        {queue.announcement}
      </div>
      {queue.loadingFailed && (
        <p role="alert">
          Queue unavailable.{" "}
          <Button variant="outline" onClick={() => queue.retry()}>
            Retry
          </Button>
        </p>
      )}
      {queue.feedback && (
        <p className="steer-feedback" role="status">
          {queue.feedback}
        </p>
      )}
      {queue.error && <p role="alert">Check the queue before retrying. {queue.error}</p>}
      {stale && editor}
      {items.length > 0 && (
        <div className="followups">
          {state?.held && (
            <p role="status">
              {queue.reserved
                ? "Delivery uncertain. Check the conversation and remove any delivered message before sending."
                : state.paused
                  ? "Queue paused. "
                  : "Queue paused. Check the failed turn before continuing."}{" "}
              <Button disabled={working || disabled || Boolean(edit)} onClick={queue.resume}>
                Send queued messages
              </Button>
            </p>
          )}
          <h2>Next turn · {items.length} queued</h2>
          <ol aria-label="Next turn">
            {items.map((item, index) => {
              if (!stale && edit?.item.id === item.id) return <li key={item.id}>{editor}</li>;
              const blocked = disabled || Boolean(edit);
              function move(to: number) {
                const ordered = items.slice();
                ordered.splice(index, 1);
                ordered.splice(to, 0, item);
                change(ordered, () => focus(item.id));
              }
              return (
                <li key={item.id}>
                  <span
                    aria-hidden="true"
                    className="grip"
                    title="Drag to reorder"
                    onPointerDown={
                      blocked || items.length < 2 ? undefined : (e) => dragFollowup(e, index, move)
                    }
                    data-ready={!blocked && items.length > 1}
                  >
                    <GripVertical />
                  </span>
                  <b>{index + 1}</b>
                  <span className="queued-text">{item.text}</span>
                  <div className="queue-actions">
                    {item.steering ? (
                      <span role="status">{state?.held ? "Unconfirmed" : "Steering…"}</span>
                    ) : (
                      queue.available && (
                        <Button
                          variant="ghost"
                          className="steer-button"
                          id={`steer-${item.id}`}
                          disabled={blocked}
                          aria-label={`Steer message ${index + 1} into current turn`}
                          onClick={() => queue.steer(item)}
                        >
                          Steer
                        </Button>
                      )
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Move message ${index + 1} up`}
                      title="Move up"
                      disabled={blocked || !index}
                      onClick={() => move(index - 1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Move message ${index + 1} down`}
                      title="Move down"
                      disabled={blocked || index === items.length - 1}
                      onClick={() => move(index + 1)}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      id={`edit-${item.id}`}
                      aria-label={`Edit message ${index + 1}`}
                      title="Edit"
                      disabled={blocked}
                      onClick={() =>
                        state && setEdit({ item, owner: state.owner, revision: state.revision })
                      }
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove message ${index + 1}`}
                      title="Remove"
                      disabled={blocked}
                      onClick={() =>
                        change(
                          items.filter((row) => row !== item),
                          () => focus((items[index + 1] ?? items[index - 1])?.id),
                        )
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </>
  );
}
