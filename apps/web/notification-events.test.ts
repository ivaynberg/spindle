import type { Thread } from "@spindle/api-contracts";
import { defaults, readPreferences } from "@spindle/settings";
import { expect, test } from "vitest";
import { channels, inputs } from "./notification-events";

test("independent browser switches and permission gating", () => {
  for (const type of ["input", "ci", "comment"] as const) {
    expect(channels(type, defaults, true)).toEqual({ app: true, system: false });
    for (const app of [true, false])
      for (const system of [true, false])
        for (const allowed of [true, false]) {
          const prefs = readPreferences((k) =>
            k === `${type}App`
              ? app
                ? "on"
                : "off"
              : k === `${type}Mac`
                ? system
                  ? "on"
                  : "off"
                : null,
          );
          expect(channels(type, prefs, allowed)).toEqual({ app, system: allowed && system });
        }
  }
});
test("one delivery question per task and revision, distinct approval and review requests", () => {
  const t = {
    id: "1",
    task: "A",
    planStatus: "question",
    planVersion: 1,
    execution: { state: "approval", ticket: 2, approval: "export" },
  } as Thread;
  const events = [...inputs([t, { ...t, id: "2", execution: undefined }])];
  expect(events).toHaveLength(2);
  const next = [
    ...inputs([
      { ...t, planVersion: 2, execution: { state: "review", ticket: 2, canCheck: false } },
    ]),
  ];
  expect(new Set([...events, ...next].map((e) => e.id)).size).toBe(4);
  expect([...inputs([{ ...t, planStatus: "complete", settled: true }])]).toHaveLength(0);
});
