import { Search } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { Prompt } from "./prompts";

export function PromptPicker({ prompts, jump }: { prompts: Prompt[]; jump: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, search] = useState("");
  const [index, select] = useState(0);
  const matches = (open ? prompts : [])
    .map((prompt, i) => ({ prompt, number: i + 1 }))
    .filter(({ prompt }) => prompt.text.toLowerCase().includes(query.trim().toLowerCase()));
  const active = matches[index];
  const activeId = active?.prompt.id;
  useLayoutEffect(() => {
    if (activeId !== undefined)
      dialog.current
        ?.querySelector(`#prompt-option-${activeId}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [activeId]);
  function choose(id: number) {
    dialog.current?.close();
    jump(id);
  }
  return (
    <>
      <button
        type="button"
        id="prompt-picker"
        aria-haspopup="dialog"
        onClick={() => {
          search("");
          select(0);
          setOpen(true);
        }}
      >
        {prompts.length} prompts
      </button>
      {open && (
        <dialog
          onClose={() => setOpen(false)}
          ref={dialog}
          className="palette prompt-picker"
          aria-label="Jump to prompt"
        >
          <div className="palette-field">
            <Search />
            <input
              role="combobox"
              aria-label="Find a prompt"
              aria-controls="prompt-options"
              aria-expanded="true"
              aria-activedescendant={active && `prompt-option-${active.prompt.id}`}
              placeholder="Find a prompt in this thread…"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                select(0);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || !active) return;
                if (e.key === "Enter") choose(active.prompt.id);
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  select(
                    (index + matches.length + (e.key === "ArrowDown" ? 1 : -1)) % matches.length,
                  );
                }
              }}
            />
            <button type="button" onClick={() => dialog.current?.close()}>
              Esc
            </button>
          </div>
          <div id="prompt-options" role="listbox" aria-label="Sent prompts">
            {matches.map(({ prompt, number }, i) => (
              <button
                key={prompt.id}
                type="button"
                tabIndex={-1}
                id={`prompt-option-${prompt.id}`}
                role="option"
                aria-selected={index === i}
                onClick={() => choose(prompt.id)}
              >
                <span>
                  <small>
                    Prompt {number}
                    {prompt.time != null && ` · ${new Date(prompt.time).toLocaleString()}`}
                  </small>
                  {prompt.text}
                </span>
              </button>
            ))}
          </div>
          {!matches.length && (
            <p role="status" className="p-4">
              No matching prompts. Try another search.
            </p>
          )}
        </dialog>
      )}
    </>
  );
}
