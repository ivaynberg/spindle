import { options } from "@spindle/settings";
import { Button } from "@spindle/ui-primitives";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useState } from "react";
import { api } from "./client";
import "./first-run.css";

export const AgentSetup = createContext<() => void>(() => {});
export function AgentSettingsLink({ label = "Agent settings" }: { label?: string }) {
  const open = useContext(AgentSetup);
  return (
    <Button type="button" variant="ghost" onClick={open}>
      {label}
    </Button>
  );
}

export function useInstallation() {
  return useQuery({
    queryKey: ["installedAgents"],
    queryFn: () => api.installedAgents.query(),
    staleTime: "static",
    networkMode: "always",
  });
}

export function StartupNotice({ focusEditor }: { focusEditor: () => void }) {
  const [dismissed, dismiss] = useState(false);
  const { data, isError } = useInstallation();
  if (dismissed || isError || !data || data.codex || data.claude) return null;
  return (
    <div className="agent-notice" role="status">
      <strong>No agent installed</strong>
      <p>
        Install Codex or Claude Code on the Spindle server to use a live agent. You can still try
        Simulated.
      </p>
      <AgentSettingsLink label="Set up agents" />
      <Button
        type="button"
        variant="ghost"
        onClick={() => {
          dismiss(true);
          focusEditor();
        }}
      >
        Dismiss
      </Button>
    </div>
  );
}

export function AgentAvailability() {
  const { data, isError, isFetching, refetch } = useInstallation();
  return (
    <div className="agent-availability">
      <div className="installation-heading">
        <h3>Installed on this server</h3>
        <Button
          variant="outline"
          aria-disabled={isFetching}
          onClick={() => {
            if (!isFetching) void refetch();
          }}
        >
          Check again
        </Button>
      </div>
      <p>
        Spindle checks the server PATH and <code>~/.local/bin</code>. Installation doesn’t verify
        sign-in.
      </p>
      <div role="status">
        {isFetching ? (
          "Checking server…"
        ) : isError || !data ? (
          "Couldn’t check the server. Try again when connected."
        ) : (
          <>
            {(["codex", "claude"] as const).map((key) => (
              <div className="setting-row" key={key}>
                <span>
                  {options.agent[key]} <code>{key}</code>
                </span>
                <span className={data[key] ? "installed" : undefined}>
                  {data[key] ? "Installed" : "Not found"}
                </span>
              </div>
            ))}
            {(!data.codex || !data.claude) && (
              <p>
                Install the CLI on the server, make its command available on PATH and sign in there.
                Then check again.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
