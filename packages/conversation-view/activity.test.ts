import { project } from "@spindle/conversation";
import { expect, test } from "vitest";
import { announcement } from "./activity";

test("show the newest running tool, then the latest started call, even for reverse completion", () => {
  const events: Parameters<typeof project>[0] = [
    { position: 1, activity: { kind: "user", text: "hello" } },
  ];
  function push(activity: (typeof events)[number]["activity"]) {
    events.push({ position: events.length + 1, activity });
    return announcement(project(events).rows.at(-1), "Codex");
  }
  expect(announcement(project(events).rows.at(-1), "Codex")).toBe("Waiting for Codex");
  expect(push({ kind: "turnReady" })).toBe("Thinking");
  for (const name of ["A", "B"])
    expect(push({ kind: "toolStart", name, callId: name, category: "read" })).toBe(
      `Reading ${name}`,
    );
  expect(push({ kind: "toolEnd", callId: "B", name: "B", outcome: "succeeded" })).toBe("Reading A");
  expect(push({ kind: "toolEnd", callId: "A", name: "A", outcome: "succeeded" })).toBe("Read B");
  expect(push({ kind: "toolEnd", callId: "C", name: "C", outcome: "failed" })).toBe(
    "Thinking · 1 failed",
  );
  expect(push({ kind: "delta", text: "Done" })).toBe("Reply streaming");
});
