import { defaults, options } from "@spindle/settings";
import { Button } from "@spindle/ui-primitives";

import { mac } from "./preferences";

export function binding(e: KeyboardEvent) {
  if (mac ? e.ctrlKey : e.metaKey) return "";
  return [
    (mac ? e.metaKey : e.ctrlKey) && "Mod",
    e.altKey && "Alt",
    e.shiftKey && "Shift",
    e.code.replace(/^Key/, ""),
  ]
    .filter(Boolean)
    .join("+");
}
export function shortcutLabel(value: string) {
  return value === "off"
    ? "Off"
    : value.replace("Mod", mac ? "⌘" : "Ctrl").replace("Alt", mac ? "⌥" : "Alt");
}
export function ShortcutEditor({
  action,
  label,
  value,
  change,
  setError,
}: {
  action: "palette" | "stopTurn";
  label: string;
  value: string;
  setError: (message: string) => void;
  change: (key: string) => void;
}) {
  return (
    <div>
      <div className="setting-row">
        <div>
          {label}
          <p>Focus the shortcut and press a modifier with a letter.</p>
        </div>
        <div className="shortcut-buttons">
          <Button
            variant="outline"
            aria-label={`${label} shortcut, ${shortcutLabel(value)}`}
            onKeyDown={(e) => {
              if (
                ["Tab", "Escape", "Meta", "Control", "Shift", "Alt"].includes(e.key) ||
                e.nativeEvent.isComposing
              )
                return;
              e.preventDefault();
              const key = binding(e.nativeEvent);
              if (Object.hasOwn(options[action], key)) change(key);
              else
                setError(
                  key === "Alt+ArrowDown"
                    ? "Reserved for Next waiting thread."
                    : key === "Mod+Comma"
                      ? "Already used by Settings."
                      : "Use a modifier and a letter.",
                );
            }}
          >
            {shortcutLabel(value)}
          </Button>
          <Button variant="ghost" onClick={() => change("off")}>
            Clear
          </Button>
          <Button variant="ghost" onClick={() => change(defaults[action])}>
            Reset
          </Button>
        </div>
      </div>
    </div>
  );
}
