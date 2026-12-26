import { organization } from "@spindle/settings";
import { Button } from "@spindle/ui-primitives";
import { useRef, useState } from "react";
import type { api } from "./client";

export type ServerSettings = Awaited<ReturnType<typeof api.settings.query>>;
export type Trust = Pick<ServerSettings, "revision" | "orgs">;

function TrustEditor({ value, onChange }: { value: Trust; onChange: (next: Trust) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  function change(orgs: string[]) {
    onChange({ ...value, orgs });
    setError("");
  }
  return (
    <>
      <label htmlFor="organization">Trusted GitHub owners</label>
      <p>
        Spindle can search these personal accounts and organizations and automatically clone a
        unique match for any task on this server.
      </p>
      <form
        className="org-entry"
        onSubmit={(e) => {
          e.preventDefault();
          const login = organization(input);
          if (!login)
            return setError("Use up to 39 letters or digits, with single hyphens between them.");
          if (value.orgs.includes(login)) return setError("This owner is already listed.");
          change([...value.orgs, login].sort());
          setInput("");
        }}
      >
        <input
          ref={field}
          id="organization"
          placeholder="Username or organization"
          autoComplete="off"
          spellCheck={false}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setError("");
          }}
        />
        <Button type="submit" variant="outline">
          Add
        </Button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="settings-note" aria-live="polite">
        {!value.orgs.length && "Local only · No trusted owners"}
        {value.orgs.map((org) => (
          <div key={org}>
            <span>{org}</span>
            <Button
              variant="ghost"
              aria-label={`Remove ${org}`}
              onClick={() => {
                change(value.orgs.filter((name) => name !== org));
                field.current?.focus();
              }}
            >
              Remove
            </Button>
          </div>
        ))}
      </div>
      <p>Removing an owner keeps its registered repositories.</p>
    </>
  );
}
function ServerDetails({ home, port }: ServerSettings) {
  return (
    <>
      <p>Read only. Restart Spindle after changing the server environment.</p>
      {Object.entries({
        "Data directory": home,
        "Local port": port,
        "External editor": "VS Code",
      }).map(([title, value], i) => (
        <div className="setting-row" key={title}>
          <div>
            <b>{title}</b>
            <p>{["SPINDLE_HOME", "SPINDLE_PORT", "Requires code on the server PATH."][i]}</p>
          </div>
          <span>{value}</span>
        </div>
      ))}
    </>
  );
}

export function ServerPanel({
  tab,
  disconnected,
  retry,
  remote,
  trust,
  onChange,
}: {
  tab: "GitHub" | "Server";
  disconnected: boolean;
  retry: () => void;
  remote?: ServerSettings;
  trust?: Trust;
  onChange: (value: Trust) => void;
}) {
  if (disconnected)
    return (
      <p role="alert">
        Server unavailable.{" "}
        <Button variant="outline" onClick={retry}>
          Retry
        </Button>
      </p>
    );
  if (!remote) return <p role="status">Loading…</p>;
  if (tab === "Server") return <ServerDetails {...remote} />;
  return <TrustEditor value={trust ?? remote} onChange={onChange} />;
}
