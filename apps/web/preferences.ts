import {
  keys,
  options,
  type Preferences,
  readPreferences,
  shortcutConflict,
  validPreference,
} from "@spindle/settings";
import { create } from "zustand";

export const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const system = matchMedia("(prefers-color-scheme: dark)");
function load() {
  return readPreferences((key) => localStorage.getItem(key));
}
export const usePrefs = create(() => ({
  values: load(),
  preview: undefined as Preferences["theme"] | undefined,
  system: system.matches,
  error: "",
}));
system.addEventListener("change", () => usePrefs.setState({ system: system.matches }));
window.addEventListener("storage", (e) => {
  if (!e.key || keys.some((k) => k === e.key)) usePrefs.setState({ values: load() });
});
export function useDark() {
  const { preview, values, system: dark } = usePrefs();
  const theme = preview ?? values.theme;
  return theme === "system" ? dark : theme === "dark";
}
export function savePrefs(changes: Partial<Preferences>, original?: Preferences) {
  for (const [key, value] of Object.entries(changes)) {
    if (
      !Object.hasOwn(options, key) ||
      typeof value !== "string" ||
      !validPreference(key as keyof Preferences, value)
    )
      throw Error("Unsupported preference. Choose a listed option.");
  }
  const latest = load();
  if (shortcutConflict({ ...latest, ...changes }))
    throw Error("Shortcut already used by Next waiting thread.");
  const changed = keys.filter((k) => changes[k] !== undefined && changes[k] !== latest[k]);
  if (original && changed.some((k) => latest[k] !== original[k]))
    throw Error("Preferences changed in another tab. Reopen Settings to review them.");
  const written = new Map<string, string | null>();
  try {
    for (const key of changed) {
      const before = localStorage.getItem(key);
      localStorage.setItem(key, String(changes[key]));
      written.set(key, before);
    }
  } catch {
    for (const [key, previous] of [...written].reverse()) {
      if (previous === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous);
    }
    throw Error("Could not save all preferences. Check browser storage and try again.");
  } finally {
    usePrefs.setState({ values: load(), error: "" });
  }
}
export function quickChange(changes: Partial<Preferences>) {
  try {
    savePrefs(changes);
  } catch {
    usePrefs.setState({ error: "Unable to save. Check browser storage." });
  }
}
