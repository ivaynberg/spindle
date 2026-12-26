import { expect, test } from "vitest";
import { markIndex, promptsFor } from "./prompts";

test("prompt stops track visible sends, steers and the final response", () => {
  expect(
    promptsFor([
      { role: "user", id: 1, text: "hello" },
      { role: "header", id: 1, start: 42, active: false, history: [], failed: false },
      { role: "assistant", id: 2, text: "partial" },
      { role: "assistant", id: 3, text: "answer" },
      { role: "user", id: 4, text: "hidden", questionTurn: true },
      { role: "assistant", id: 5, text: "unrelated" },
      { role: "user", id: 6, text: "/compact", compact: true },
      { role: "user", id: 7, text: "assignment", assignment: "assignment" },
      { role: "user", id: 8, text: "", attachments: [{ id: "a", name: "bill.txt", size: 15 }] },
      { role: "steer", id: 9, text: "pause here" },
    ]),
  ).toEqual([
    { id: 1, text: "hello", time: 42, reply: "answer" },
    { id: 8, text: "bill.txt" },
    { id: 9, text: "pause here" },
  ]);
});
test("dense rails preserve both endpoints and group adjacent messages", () => {
  const indices = Array.from({ length: 1000 }, (_, i) => markIndex(i, 1000, 32));
  expect([...new Set(indices)]).toEqual(Array.from({ length: 32 }, (_, i) => i));
});
