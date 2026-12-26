import type { PushReview } from "@spindle/api-contracts";
import { Reply } from "@spindle/conversation-view";
import { Button } from "@spindle/ui-primitives";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api } from "./client";
export function PullDraft({
  id,
  review,
  parent,
  disabled,
  close,
}: {
  id: string;
  review: PushReview;
  parent?: number;
  disabled: boolean;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState(true);
  const { repo, revision, token } = review;
  const draft = useMutation({
    mutationFn: () => api.draftPull.mutate({ id, repo, revision }),
  });
  function generate() {
    draft.mutate(undefined, {
      onSuccess: (d) => {
        setTitle(d.title);
        setBody(d.body);
        setPreview(true);
      },
      onError: () => setPreview(false),
    });
  }
  const create = useMutation({
    mutationFn: () =>
      api.createPull.mutate({
        id,
        repo,
        revision,
        parent,
        token: token || undefined,
        title,
        body,
        confirmed: true,
      }),
    retry: false,
    onSuccess: () => close(),
  });
  const busy = draft.isPending || create.isPending;
  return (
    <>
      <Button
        disabled={disabled}
        onClick={() => {
          dialog.current?.showModal();
          if (!draft.isPending && !title && !body) generate();
        }}
      >
        PR details…
      </Button>
      <dialog
        className="pull-draft"
        ref={dialog}
        aria-label="Create pull request"
        onCancel={(e) => {
          if (create.isPending) e.preventDefault();
        }}
      >
        <h2>Create pull request</h2>
        {parent && (
          <small>
            Follow-up to {repo}#{parent}
          </small>
        )}
        <div>
          {repo} · {review.branch} → {review.target}
        </div>
        <code>{review.head}</code>
        <Button
          variant="outline"
          disabled={create.isPending}
          onClick={() => {
            if (draft.isPending) {
              draft.reset();
              setPreview(false);
            } else if ((!title && !body) || confirm("Replace this draft?")) generate();
          }}
        >
          {draft.isPending
            ? "Write manually"
            : title || body
              ? "Regenerate"
              : "Generate with agent"}
        </Button>
        {draft.isPending && <span role="status"> Drafting…</span>}
        <label>
          Title
          <input
            maxLength={256}
            value={title}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        Description{" "}
        <Button variant="ghost" disabled={busy} onClick={() => setPreview(!preview)}>
          {preview ? "Edit" : "Preview"}
        </Button>
        {preview ? (
          <Reply text={body} />
        ) : (
          <textarea
            aria-label="Description"
            maxLength={50000}
            rows={7}
            value={body}
            disabled={busy}
            onChange={(e) => setBody(e.target.value)}
          />
        )}
        <small>
          {token
            ? "Push this commit to GitHub and open a PR. CI may run."
            : "This commit is on GitHub. No push required."}
        </small>
        {(draft.error || create.error) && (
          <p role="alert">{(create.error || draft.error)?.message}</p>
        )}
        <Button
          variant="outline"
          disabled={create.isPending}
          onClick={() => dialog.current?.close()}
        >
          Back to review
        </Button>{" "}
        <Button
          disabled={disabled || busy || !title.trim() || !body.trim() || create.isError}
          onClick={() => create.mutate()}
        >
          {create.isPending ? "Creating…" : token ? "Push and create PR" : "Create PR"}
        </Button>
      </dialog>
    </>
  );
}
