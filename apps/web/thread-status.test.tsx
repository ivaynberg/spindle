import type { Thread } from "@spindle/api-contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { elapsed, status, ThreadStatus } from "./thread-status";

test("compact durations keep complete units and clamp clock skew", () => {
  expect([-1, 59, 60, 480, 3599, 3600, 86399, 86400].map((s) => elapsed(s * 1000))).toEqual([
    "0s",
    "59s",
    "1m",
    "8m",
    "59m",
    "1h 0m",
    "23h 59m",
    "1d 0h",
  ]);
});
test("thread reasons take precedence over timing", () => {
  const t = { working: true, wake: 0 } as Thread;
  expect(renderToStaticMarkup(<ThreadStatus thread={t} />)).toContain(">Working</small>");
  expect(status({ ...t, waitingOn: "API" })[0]).toBe("Awaiting reply");
  expect(status({ ...t, preparation: { remaining: [], failed: true } })[0]).toBe("Setup failed");
  expect(status({ ...t, preparation: { remaining: [], failed: false } })[0]).toBe("Preparing");
  for (const [state, label] of Object.entries({
    pending: "Queued",
    interrupted: "Queued",
    review: "Needs review",
    approval: "Needs approval",
    running: "Working",
  })) {
    const thread = { ...t, execution: { state, ticket: 1, canCheck: false } };
    expect(status(thread)[0]).toBe(label);
    expect(status({ ...thread, settled: true })[0]).toBe("Settled");
    expect(status({ ...thread, wake: Date.now() + 5000 })[0]).toBe("Snoozed");
  }
});
