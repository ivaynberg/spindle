import type { MergeInput, PullHistory } from "@spindle/api-contracts";
import { Button } from "@spindle/ui-primitives";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";

type Review = Omit<MergeInput, "confirmed"> & { branch: string; title: string };
export function useMerges(id: string | undefined, online: boolean) {
  const history = useQuery({
    queryKey: ["pulls", id],
    enabled: !!id,
    queryFn: () => api.pulls.query(id ?? ""),
  });
  const [review, set] = useState<Review>();
  useEffect(() => {
    if (review && review.id !== id) set(undefined);
  }, [id, review]);
  const merge = useMutation({
    mutationFn: (input: MergeInput) => api.mergePull.mutate(input),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pulls"] });
    },
  });
  const data = history.data;
  const actions = (
    !id || !online || history.isError || merge.isPending ? [] : (data?.items ?? [])
  ).flatMap((p) => {
    const last = data?.attempts?.[p.node];
    if (!id || data?.eligibility?.[p.node]?.blockers.length !== 0 || last?.blocked) return [];
    const { repo, number, node, head, target, branch, title } = p;
    const snapshot = {
      id,
      repo,
      number,
      node,
      head,
      target,
      branch,
      title,
      revision: data.plan?.revision ?? 0,
      previous: last?.id ?? 0,
    };
    return [
      {
        snapshot,
        node,
        label: `Merge ${repo} #${number}…`,
        detail: `${repo} #${number} · ${head.slice(0, 8)} → ${target}`,
        run: () => {
          merge.reset();
          set(snapshot);
        },
      },
    ];
  });
  return {
    history,
    actions,
    merge,
    review: review?.id === id ? review : undefined,
    close: () => set(undefined),
  };
}
export type Merges = ReturnType<typeof useMerges>;
export function MergeDialog({ controls }: { controls: Merges }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { review, close, merge } = controls;
  useLayoutEffect(() => {
    const el = ref.current;
    if (review) el?.showModal();
    return () => el?.close();
  }, [review]);
  if (!review) return null;
  const { branch, title, ...input } = review;
  function dismiss(submit = false) {
    ref.current?.close();
    if (submit || document.activeElement === document.body)
      document.getElementById(`merge-pr-${input.node}`)?.focus();
    close();
  }
  const current = controls.actions.find((a) => a.node === input.node)?.snapshot;
  const valid =
    current &&
    current.head === input.head &&
    current.target === input.target &&
    current.previous === input.previous &&
    current.revision === input.revision;
  return (
    <dialog
      className="merge-dialog"
      ref={ref}
      aria-labelledby="merge-title"
      onCancel={() => dismiss()}
    >
      <h2 id="merge-title">
        Merge {input.repo} #{input.number}?
      </h2>
      <div>
        <strong>{title}</strong>
        <br />
        {branch} → {input.target}
        <br />
        <code>{input.head}</code>
        {input.revision > 0 && <p>Approved plan v{input.revision}</p>}
      </div>
      <p>
        Spindle will recheck the head, target, protections, checks, reviews and prerequisites.
        GitHub may queue this merge.
      </p>
      {!valid && <p role="alert">This confirmation expired. Close and review the current PR.</p>}
      <footer>
        <Button variant="outline" onClick={() => dismiss()}>
          Cancel
        </Button>
        <Button
          disabled={!valid}
          onClick={() => {
            dismiss(true);
            merge.mutate({ ...input, confirmed: true });
          }}
        >
          Confirm merge
        </Button>
      </footer>
    </dialog>
  );
}
export function Attempt({ last }: { last?: NonNullable<PullHistory["attempts"]>[string] }) {
  if (!last) return null;
  return (
    <details className="attempt">
      <summary>
        <span role="status">Merge attempt · {last.outcome}</span>
        {last.outcome === "Unverified" ? " · Refresh to verify" : ""}
      </summary>
      <p>
        {last.head.slice(0, 8)} → {last.target} · {new Date(last.started).toLocaleString()}
      </p>
    </details>
  );
}
