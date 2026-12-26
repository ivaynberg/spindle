import { type EnvironmentRules, matchesEnvironment, parseEnvironment } from "@spindle/settings";
import { Button } from "@spindle/ui-primitives";
import { useLayoutEffect, useRef, useState } from "react";
import { api, queryClient } from "./client";

const samples = [
  "AWS_REGION",
  "PROJECT_ID",
  "PROJECT_ENV",
  "API_TOKEN",
  "GITHUB_TOKEN",
  "SPINDLE_HOME",
  "GIT_AUTHOR_NAME",
];

export function useEnvironment(saved?: EnvironmentRules) {
  const [draft, setDraft] = useState<{ text: string; revision: number; confirmAll: boolean }>();
  const text = draft?.text ?? saved?.patterns.join(",") ?? "";
  const patterns = parseEnvironment(text);
  const stale = !!draft && draft.revision !== saved?.revision;
  const changed = !!draft && (stale || patterns?.join(",") !== saved?.patterns.join(","));
  const full = patterns?.includes("*");
  const matches = samples.filter((name) => patterns?.some((p) => matchesEnvironment(name, p)));
  const blocked = stale || !patterns || !!(full && changed && !draft?.confirmAll);
  const confirmation = useRef<HTMLLabelElement>(null);
  useLayoutEffect(() => {
    if (full && changed) confirmation.current?.scrollIntoView({ block: "nearest" });
  }, [full, changed]);
  function edit(text: string) {
    if (saved) setDraft({ text, revision: draft?.revision ?? saved.revision, confirmAll: false });
  }
  async function save() {
    if (!draft || !changed || blocked) return;
    const environment = await api.updateEnvironment.mutate(draft);
    queryClient.setQueryData<Awaited<ReturnType<typeof api.settings.query>>>(
      ["settings"],
      (old) => old && { ...old, environment },
    );
    setDraft(undefined);
    void queryClient.resetQueries({ queryKey: ["models"] });
  }
  return {
    changed,
    blocked,
    stale,
    save,
    reset: () => edit(""),
    reload: () => setDraft(undefined),
    editor: (unavailable: boolean, retry: () => void) => (
      <section className="agent-environment">
        <label htmlFor="environment-patterns">Environment variables</label>{" "}
        <small>Server-wide</small>
        <p id="environment-help">
          Allow extra names for new Codex and Claude Code processes. Separate patterns with commas.{" "}
          <code>*</code> matches zero or more characters, including the whole name.
        </p>
        <input
          id="environment-patterns"
          type="text"
          autoComplete="off"
          spellCheck={false}
          disabled={unavailable || stale}
          value={text}
          onChange={(e) => edit(e.target.value)}
          aria-invalid={!patterns}
          aria-describedby="environment-help environment-format environment-result"
          placeholder="AWS_REGION, PROJECT_*, *_TOKEN"
        />
        <p id="environment-format">
          Case-sensitive. Enter names only. Leave blank for the minimum.
        </p>
        <div
          id="environment-result"
          role="status"
          className="settings-note"
          data-full-access={!!full}
        >
          {unavailable ? (
            <>
              Connect to the server to edit environment rules.{" "}
              <Button variant="outline" onClick={retry}>
                Retry
              </Button>
            </>
          ) : !patterns ? (
            "Use letters, digits, underscores and * only. Separate names with commas, avoid leading digits and keep the list within 4,096 characters."
          ) : full ? (
            "Full access includes all server variables, even Git configuration, Spindle settings and credentials."
          ) : !patterns.length ? (
            "Minimum only · Home, executable paths, locale, temporary directory and shell settings."
          ) : matches.length ? (
            `Sample matches · ${matches.join(", ")}`
          ) : (
            "No matches in this sample. Rules also apply to future names."
          )}
        </div>
        {full && changed && draft && (
          <label ref={confirmation} className="environment-confirm">
            <input
              type="checkbox"
              checked={draft.confirmAll}
              onChange={(e) => setDraft({ ...draft, confirmAll: e.target.checked })}
            />{" "}
            Allow all variables for both clients on this server
          </label>
        )}
        <details>
          <summary>What changes?</summary>
          <p>
            New provider processes use these rules for conversations, model discovery, titles, PR
            drafts and delivery reviews. Running processes keep their environment. Spindle adds its
            tools to PATH. Only patterns are saved. This does not restrict files or CLI sign-ins.
          </p>
        </details>
      </section>
    ),
  };
}
