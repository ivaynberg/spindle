import type { Activity } from "@spindle/session-events";
export function simulate(text: string, legacy = false): Activity[] {
  if (legacy)
    return [
      { kind: "tool", name: "Read conversation", result: "Message received" },
      { kind: "tool", name: "Check session", result: "Simulated agent ready" },
      ...simulate(text)
        .filter((e) => e.kind === "delta" || e.kind === "done" || e.kind === "failure")
        .map((e) => (e.kind === "delta" ? { kind: "delta" as const, text: e.text } : e)),
    ];
  const fail = text === "Simulate interrupted reply";
  return [
    { kind: "turnReady" },
    {
      kind: "summaryDelta",
      summaryId: "check",
      text: "Checking the local conversation and session",
    },
    { kind: "toolStart", callId: "read", category: "read", name: "Read", target: "conversation" },
    {
      kind: "toolEnd",
      callId: "read",
      name: "Read",
      outcome: "succeeded",
      result: "Message received",
    },
    {
      kind: "toolStart",
      callId: "check",
      category: "read",
      name: "Check session",
      target: "session settings",
    },
    {
      kind: "toolEnd",
      callId: "check",
      name: "Check session",
      outcome: fail ? "failed" : "succeeded",
      result: fail ? "Session interrupted" : "Simulated agent ready",
    },
    { kind: "delta", messageId: "reply", text: "I received your message" },
    { kind: "delta", messageId: "reply", text: " in this local thread. " },
    ...(fail
      ? [{ kind: "failure" as const, text: "Simulated interruption." }]
      : [
          {
            kind: "delta" as const,
            messageId: "reply",
            text: "The simulated agent can test conversation recovery without accessing your files.",
          },
          { kind: "done" as const, summary: text.slice(0, 80) },
        ]),
  ];
}
