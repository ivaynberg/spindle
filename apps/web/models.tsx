import type { ClaudeMode } from "@spindle/api-contracts";
import { options } from "@spindle/settings";
import { Button } from "@spindle/ui-primitives";
import { useQuery } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { ModePicker, savedMode } from "./claude-mode";
import { api } from "./client";
import { AgentSettingsLink, useInstallation } from "./first-run";

export type Client = keyof typeof options.agent;
const draftKey = "spindle.draft.client";
type Selection = { agent: Client; model: string; mode?: ClaudeMode };
function readChoice(): Selection | undefined {
  const saved = sessionStorage.getItem(draftKey);
  if (!saved) return;
  const [agent, model, mode] = saved.split(" ", 3);
  if (Object.hasOwn(options.agent, agent) && model !== undefined)
    return { agent: agent as Client, model, mode: savedMode(mode) };
}
export function modelError(error: Error | null) {
  return error instanceof TRPCClientError && error.data?.code === "PRECONDITION_FAILED";
}
export function useModels(fallback: Client, enabled: boolean, remember = false) {
  const [selection, set] = useState(() => (remember ? readChoice() : undefined));
  const [reset, announce] = useState(false);
  const [blocked, block] = useState("");
  const agent = selection?.agent ?? fallback;
  const model = selection?.model ?? "";
  function change(next?: Selection) {
    set(next);
    block("");
    announce(!!next && agent !== next.agent && (!!model || reset));
    if (!remember) return;
    if (next)
      sessionStorage.setItem(draftKey, `${next.agent} ${next.model} ${next.mode ?? "auto"}`);
    else sessionStorage.removeItem(draftKey);
  }
  const query = useQuery({
    queryKey: ["models", enabled ? agent : null],
    queryFn: () => api.models.query(agent),
    enabled,
    staleTime: "static",
    gcTime: 0,
    networkMode: "always",
  });
  const list = query.data?.models ?? [];
  const missing = !!model && !list.some((m) => m.id === model);
  const error =
    !enabled || query.isFetching
      ? ""
      : query.isError
        ? modelError(query.error)
          ? query.error.message
          : "Couldn’t load models. Check your server connection and retry."
        : !list.length
          ? "No models available."
          : blocked || (missing ? "Selected model unavailable." : "");
  const resolved = query.data?.defaultModel;
  const status = query.isFetching
    ? "Loading models…"
    : model
      ? ""
      : (reset ? "Model reset to Client default. " : "") +
        (resolved
          ? `Default · ${list.find((m) => m.id === resolved)?.label ?? resolved}`
          : "Model resolved at launch.");
  return {
    agent,
    model,
    list,
    mode: selection?.mode ?? "auto",
    changeMode: (mode: ClaudeMode) => change({ agent, model, mode }),
    blocked,
    loading: query.isFetching,
    ready: enabled && !error && !query.isFetching && !!list.length,
    error,
    status,
    missing,
    change,
    reject(error: Error) {
      if (modelError(error)) block(error.message);
    },
    retry() {
      block("");
      void query.refetch();
    },
  };
}
// Closed native selects can implicitly submit the surrounding form on Enter.
function keepDraft(event: KeyboardEvent<HTMLSelectElement>) {
  if (event.key === "Enter") event.preventDefault();
}
export function Pickers({
  choice,
  choose,
  busy,
}: {
  choice: ReturnType<typeof useModels>;
  choose: (agent: Client) => void;
  busy: boolean;
}) {
  const { agent, model, list, error, status, missing } = choice;
  const installation = useInstallation();
  const clientRef = useRef<HTMLSelectElement>(null);
  const modelRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (!busy && choice.blocked && document.activeElement === document.body)
      modelRef.current?.focus();
  }, [busy, choice.blocked]);
  return (
    <div className="pickers">
      <label>
        Client
        <select
          onKeyDown={keepDraft}
          ref={clientRef}
          disabled={busy}
          value={agent}
          onChange={(e) => {
            const next = e.target.value as Client;
            choice.change({ agent: next, model: "" });
            choose(next);
          }}
        >
          {Object.entries(options.agent).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Model
        <select
          onKeyDown={keepDraft}
          ref={modelRef}
          disabled={busy || !list.length || choice.loading}
          value={model}
          onChange={(e) => choice.change({ agent, model: e.target.value, mode: choice.mode })}
        >
          <option value="">Client default</option>
          {missing && (
            <option disabled value={model}>
              {model}
              {!choice.loading && list.length ? " (unavailable)" : ""}
            </option>
          )}
          {list.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      {agent === "claude" && (
        <ModePicker disabled={busy} value={choice.mode} change={choice.changeMode} />
      )}
      <small role="status">{!error && status}</small>
      {error && (
        <div role="alert">
          {error} Choose another option or{" "}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              clientRef.current?.focus();
              choice.retry();
              if (agent !== "fixture") void installation.refetch();
            }}
          >
            Retry
          </Button>
          {agent !== "fixture" && <AgentSettingsLink />}
        </div>
      )}
    </div>
  );
}
