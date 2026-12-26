import type { Preferences } from "@spindle/settings";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { usePrefs } from "./preferences";

export function permission(): NotificationPermission | "unavailable" {
  return window.Notification?.permission ?? "unavailable";
}
const states = {
  default: ["Not requested", "Spindle asks for permission when you save a macOS alert."],
  denied: [
    "Denied",
    "Allow notifications for this site in your browser and for your browser in System Settings → Notifications.",
  ],
  granted: [
    "Allowed",
    "Check System Settings → Notifications if your browser alerts don’t appear.",
  ],
  unavailable: [
    "Unavailable",
    "This browser cannot send system alerts here. Try a secure connection or enable in-app alerts.",
  ],
};
export const useWarning = create(() => ({ message: "" }));
export async function requestAlerts() {
  let status = permission();
  try {
    if (status === "default") status = await Notification.requestPermission();
  } catch {
    status = "unavailable";
  }
  useWarning.setState({
    message:
      status === "granted"
        ? ""
        : "Preferences saved. macOS alerts are off. " +
          (status === "default" ? "Retry in Settings → Notifications." : states[status][1]),
  });
}
export function NotificationSettings({
  draft,
  edit,
}: {
  draft: Preferences;
  edit: (changes: Partial<Preferences>) => void;
}) {
  const saved = usePrefs((s) => s.values);
  const [status, set] = useState(permission);
  useEffect(() => {
    const refresh = () => set(permission());
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const [title, detail] = states[status];
  return (
    <>
      <p>Choose where to receive alerts for all threads in this browser.</p>
      <div className="alert-row">
        <small>Event</small>
        <small>In-app</small>
        <small>macOS</small>
      </div>
      {(
        [
          ["Input requests", "input"],
          ["CI failures", "ci"],
          ["PR review comments", "comment"],
        ] as const
      ).map(([label, event]) => (
        <div key={event} className="alert-row">
          <b>{label}</b>
          {(["App", "Mac"] as const).map((channel) => {
            const key = `${event}${channel}` as const;
            const on = draft[key] === "on";
            return (
              <button
                key={key}
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`${label} · ${channel === "App" ? "In-app" : "macOS"}`}
                onClick={() => edit({ [key]: on ? "off" : "on" })}
              />
            );
          })}
        </div>
      ))}
      <div className="settings-note">
        <b>macOS permission · {title}</b>
        <p>{detail}</p>
        {status === "default" && [saved.inputMac, saved.ciMac, saved.commentMac].includes("on") && (
          <button
            type="button"
            onClick={async () => {
              await requestAlerts();
              set(permission());
            }}
          >
            Request permission
          </button>
        )}
      </div>
    </>
  );
}
