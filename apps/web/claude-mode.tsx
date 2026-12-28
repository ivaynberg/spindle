import type { ClaudeMode, Thread } from "@spindle/api-contracts";
import { availableModes } from "@spindle/settings";
import { useMutation } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";
import { usePrefs } from "./preferences";
import "./claude-mode.css";

export const modes: Record<ClaudeMode, [string, string]> = {
  auto: ["Auto", "Claude reviews tool calls automatically."],
  manual: [
    "Manual",
    "Claude uses CLI permission rules. Requests requiring interactive approval are denied.",
  ],
  acceptEdits: [
    "Accept edits",
    "Claude can edit files without asking. Other CLI rules still apply.",
  ],
  plan: ["Plan", "Claude explores and proposes a plan without editing project files."],
  dontAsk: ["Don’t ask", "Claude denies tool requests that would require permission."],
};

export function cycleMode(
  event: ReactKeyboardEvent<HTMLTextAreaElement>,
  current: ClaudeMode | undefined,
  change: (next: ClaudeMode) => void,
) {
  if (
    !current ||
    event.key !== "Tab" ||
    !event.shiftKey ||
    event.metaKey ||
    event.altKey ||
    event.ctrlKey ||
    event.nativeEvent.isComposing ||
    event.currentTarget.readOnly
  )
    return;
  const modeOrder = availableModes(usePrefs.getState().values.ignoredClaudeModes, current);
  if (modeOrder.length < 2) return;
  event.preventDefault();
  if (!event.repeat) change(modeOrder[(modeOrder.indexOf(current) + 1) % modeOrder.length]);
}

export function savedMode(value: string | undefined): ClaudeMode {
  return value && Object.hasOwn(modes, value) ? (value as ClaudeMode) : "auto";
}
function Hint({ text }: { text: string }) {
  const tip = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [shown, show] = useState(false);
  useEffect(() => {
    if (!shown) return;
    function hide() {
      show(false);
    }
    function dismissHint(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        hide();
      }
    }
    function outside(e: PointerEvent) {
      if (!button.current?.contains(e.target as Node)) hide();
    }
    document.addEventListener("keydown", dismissHint, true);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", hide);
    document.addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("keydown", dismissHint, true);
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", hide);
      document.removeEventListener("scroll", hide, true);
    };
  }, [shown]);
  function open() {
    const el = tip.current,
      anchor = button.current;
    if (!el || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const top = innerWidth <= 600 ? anchor.closest("form")?.getBoundingClientRect().top : rect.top;
    el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, rect.left - el.offsetWidth / 2))}px`;
    el.style.top = `${Math.max(6, (top ?? rect.top) - el.offsetHeight - 8)}px`;
    show(true);
  }
  return (
    <>
      <button
        type="button"
        className="mode-info"
        ref={button}
        aria-label="About this mode"
        aria-describedby="mode-hint"
        onFocus={open}
        onClick={open}
        onBlur={() => show(false)}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") open();
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !e.currentTarget.matches(":focus-visible")) show(false);
        }}
      >
        <Info />
      </button>
      <span
        ref={tip}
        id="mode-hint"
        role="tooltip"
        style={{ visibility: shown ? "visible" : "hidden" }}
      >
        {text}
      </span>
    </>
  );
}

export function ModePicker({
  value,
  change,
  live = false,
  disabled,
  pending = false,
}: {
  value: ClaudeMode;
  change: (mode: ClaudeMode) => void;
  live?: boolean;
  disabled: boolean;
  pending?: boolean;
}) {
  const ignored = usePrefs((state) => state.values.ignoredClaudeModes);
  const modeOrder = availableModes(ignored, value);
  return (
    <div className="claude-mode" data-live={live}>
      <div>
        <label htmlFor="claude-mode" className={live ? "sr-only" : undefined}>
          Mode
        </label>
        <Hint text={modes[value][1]} />
      </div>
      <select
        id="claude-mode"
        value={value}
        disabled={disabled}
        aria-disabled={pending || disabled}
        onPointerDown={(e) => {
          if (pending) e.preventDefault();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || (pending && e.key !== "Tab")) e.preventDefault();
        }}
        onChange={(e) => {
          if (!pending) change(e.target.value as ClaudeMode);
        }}
      >
        {modeOrder.map((key) => (
          <option key={key} value={key}>
            {live ? "Mode · " : ""}
            {modes[key][0]}
          </option>
        ))}
      </select>
      {!live && (
        <span role="status" className="sr-only">
          {modes[value][0]} selected
        </span>
      )}
    </div>
  );
}

export function useClaudeMode(thread?: Thread) {
  const request = useMutation({
    mutationFn: (input: Parameters<typeof api.changeMode.mutate>[0]) =>
      api.changeMode.mutate(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["threads"] }),
  });
  const current = thread?.mode;
  const next = request.variables?.mode;
  const change = (mode: ClaudeMode) => {
    if (thread && current && !request.isPending)
      request.mutate({ id: thread.id, previous: current, mode });
  };
  const failed = request.isError && next && current && request.variables?.previous === current;
  return {
    change,
    pending: request.isPending,
    notice: failed ? (
      <div className="mode-error" role="alert">
        Couldn’t switch to {modes[next][0]}. {modes[current][0]} is still selected.{" "}
        <button
          type="button"
          className="action"
          onClick={() => {
            document.getElementById("claude-mode")?.focus();
            change(next);
          }}
        >
          Retry {modes[next][0]}
        </button>
      </div>
    ) : (
      <span role="status" className="sr-only">
        {next && request.isPending
          ? `Switching to ${modes[next][0]}`
          : request.isSuccess && current === next && current
            ? `${modes[current][0]} selected`
            : ""}
      </span>
    ),
  };
}
