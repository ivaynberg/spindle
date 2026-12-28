import { type ClaudeMode, claudeMode } from "@spindle/session-events";

export const modeOrder: readonly ClaudeMode[] = claudeMode.options;
export function availableModes(ignored: string, current?: ClaudeMode) {
  const hidden = ignored.split(",");
  return modeOrder.filter((mode) => mode === current || !hidden.includes(mode));
}

export function organization(input: string) {
  const login = input.trim().toLowerCase();
  return login.length <= 39 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(login) ? login : undefined;
}
const palette: Record<string, string> = { off: "Off" };
for (const prefix of ["Mod", "Alt", "Mod+Alt", "Mod+Shift", "Alt+Shift", "Mod+Alt+Shift"]) {
  for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    const key = `${prefix}+${letter}`;
    palette[key] = key;
  }
}
const toggle = { on: "On", off: "Off" };
export const options = {
  ignoredClaudeModes: {} as Record<string, string>,
  recap: toggle,
  recapMinutes: {} as Record<string, string>,
  inputApp: toggle,
  inputMac: toggle,
  ciApp: toggle,
  ciMac: toggle,
  commentApp: toggle,
  commentMac: toggle,

  theme: { light: "Light", dark: "Dark", system: "System" },
  grouping: { thread: "Thread", task: "Task" },
  sendKey: { enter: "Enter", modifier: "Modifier + Enter" },
  agent: { fixture: "Simulated", codex: "Codex", claude: "Claude Code" },
  comparison: {
    unpushed: "Unpushed",
    uncommitted: "Uncommitted",
    all: "All changes",
    turn: "Last turn",
  },
  layout: { stacked: "Stacked", split: "Side by side" },
  palette,
  stopTurn: { ...palette, Escape: "Escape" } as Record<string, string>,
  nextWaiting: { ArrowDown: "↓", KeyJ: "J", off: "Off" },
};
export type Preferences = { [K in keyof typeof options]: keyof (typeof options)[K] };
export const defaults: Preferences = {
  ignoredClaudeModes: "",
  recap: "on",
  recapMinutes: "10",
  inputApp: "on",
  inputMac: "off",
  ciApp: "on",
  ciMac: "off",
  commentApp: "on",
  commentMac: "off",

  theme: "light",
  grouping: "thread",
  sendKey: "enter",
  agent: "fixture",
  comparison: "unpushed",
  layout: "stacked",
  palette: "Mod+K",
  stopTurn: "Escape",
  nextWaiting: "ArrowDown",
};
export const keys = Object.keys(options) as (keyof Preferences)[];
export function validPreference(key: keyof Preferences, value: string) {
  if (key === "ignoredClaudeModes") {
    const selected = value.split(",");
    const ignored = modeOrder.filter((mode) => selected.includes(mode));
    return ignored.length < modeOrder.length && ignored.join(",") === value;
  }
  return key === "recapMinutes"
    ? /^[1-9]\d{0,3}$/.test(value) && Number(value) <= 1440
    : Object.hasOwn(options[key], value);
}
export function readPreferences(read: (key: string) => string | null): Preferences {
  const result = { ...defaults };
  for (const key of keys) {
    const value = read(key);
    if (value && validPreference(key, value)) Object.assign(result, { [key]: value });
  }
  if (shortcutConflict({ ...result, stopTurn: "off" })) result.palette = defaults.palette;
  if (shortcutConflict(result)) result.stopTurn = defaults.stopTurn;
  return result;
}
export function shortcutConflict({ palette, nextWaiting, stopTurn }: Preferences) {
  return (
    (stopTurn !== "off" && stopTurn === palette) ||
    ([palette, stopTurn].includes("Alt+J") && nextWaiting === "KeyJ")
  );
}
export { type EnvironmentRules, matchesEnvironment, parseEnvironment } from "./environment";
