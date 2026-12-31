import type { Experimental } from "@spindle/api-contracts";

export const flags = [
  {
    key: "decisionInbox",
    label: "Decision Inbox",
    help: "Collect agent questions across tasks. Approvals stay in their original screens.",
  },
  {
    key: "conflictPrediction",
    label: "Conflict Prediction",
    help: "Warn when threads edit overlapping parts of the same file.",
  },
  {
    key: "coordination",
    label: "Automatic Conflict Coordination",
    help: "Notify both threads once per overlap. Agents can agree on ownership or ask you to decide. Requires Conflict Prediction.",
  },
] as const;
export type Flag = (typeof flags)[number]["key"];

export function ExperimentalFields({
  value,
  disabled,
  change,
}: {
  value: Experimental;
  disabled: boolean;
  change: (value: Experimental) => void;
}) {
  return (
    <>
      {flags.map(({ key, label, help }) => (
        <div className="setting-row" key={key}>
          <span>
            <label htmlFor={key}>{label}</label>
            <p id={`${key}-help`}>{help}</p>
          </span>
          <select
            id={key}
            aria-describedby={`${key}-help`}
            disabled={disabled || (key === "coordination" && !value.conflictPrediction)}
            value={value[key] ? "on" : "off"}
            onChange={(e) => {
              const next = { ...value, [key]: e.target.value === "on" };
              if (!next.conflictPrediction) next.coordination = false;
              change(next);
            }}
          >
            <option value="off">Off</option>
            <option value="on">On</option>
          </select>
        </div>
      ))}
      <p className="settings-note">
        These choices apply to every browser connected to this server. Notices don’t start agent
        turns or grant permission to edit or merge. Turning off Conflict Prediction also turns off
        coordination. Pending inbox questions remain in their threads.
      </p>
    </>
  );
}
