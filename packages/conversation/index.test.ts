import type { Activity } from "@spindle/session-events";
import { expect, test } from "vitest";
import { project } from "./index";

test("overlapping replay is idempotent, gaps fail", () => {
  const entry = { position: 1, activity: { kind: "delta", text: "A" } } as const;
  expect(project([entry, entry, { ...entry, position: 2 }]).rows).toEqual([
    { role: "assistant", id: 1, text: "AA" },
  ]);
  expect(() => project([{ ...entry, position: 2 }])).toThrow();
});

function turn(...events: Activity[]) {
  const inputs: Activity[] = [{ kind: "user", text: "test", atMs: 100 }, ...events];
  return project(inputs.map((activity, i) => ({ position: i + 1, activity }))).rows;
}
function start(callId: string): Activity {
  return { kind: "toolStart", name: callId, category: "read", callId };
}
function end(callId: string): Activity {
  return { kind: "toolEnd", name: callId, callId, outcome: "succeeded", result: callId };
}
test("waiting, thinking and work share a slot until prose starts", () => {
  const ready = { kind: "turnReady" } as const;
  expect(turn().at(-1)).toMatchObject({ id: 1, live: true, waiting: "waiting" });
  expect(turn(ready).at(-1)).toMatchObject({ id: 1, live: true, items: [] });
  const events: Activity[] = [ready, start("a"), start("b"), end("b"), start("b")];
  expect(turn(...events).at(-1)).toMatchObject({
    id: 1,
    live: true,
    items: [
      { name: "a", status: "running" },
      { name: "b", status: "succeeded" },
    ],
  });
  events.push({ kind: "delta", messageId: "m", text: "hel" }, end("a"), {
    kind: "delta",
    messageId: "m",
    text: "lo",
  });
  expect(turn(...events).slice(2)).toMatchObject([
    { live: false, items: [{ result: "a" }, { result: "b" }] },
    { role: "assistant", text: "hello" },
  ]);
  expect(turn(...events, { kind: "messageEnd", messageId: "m" }).at(-1)).toMatchObject({
    role: "activity",
    live: true,
    items: [],
  });
  expect(
    turn(...events, start("c"), { kind: "failure", atMs: 350, text: "oops" }, end("c")).slice(-2),
  ).toMatchObject([{ live: false, items: [{ status: "interrupted" }] }, { role: "failure" }]);
});
test("summary chunks, missing starts and old tool pairs survive replay", () => {
  const summary = { kind: "summaryDelta", summaryId: "s", text: "test" } as const;
  const rows = turn(
    summary,
    summary,
    end("orphan"),
    end("orphan"),
    { kind: "tool", name: "legacy", result: "" },
    { kind: "done", summary: "ok", atMs: 800 },
  );
  expect(rows.slice(1)).toMatchObject([
    {
      start: 100,
      end: 800,
      active: false,
      history: [{ text: "testtest" }, { result: "orphan" }, { status: "unknown", result: "" }],
    },
  ]);
});
test("a thousand calls keep start order across reverse completion", () => {
  const ids = Array.from({ length: 1000 }, (_, i) => String(i));
  const group = turn(...ids.map(start), ...ids.toReversed().map(end)).at(-1);
  expect(
    group?.role === "activity" && group.items.map((i) => i.kind === "call" && i.result),
  ).toEqual(ids);
});

test("completion folds interleaved work and commentary but leaves the answer outside", () => {
  const rows = turn(
    { kind: "delta", messageId: "a", text: "Checking" },
    start("one"),
    { kind: "summaryDelta", summaryId: "s", text: "Reviewing" },
    { kind: "delta", messageId: "b", text: "Almost done" },
    start("two"),
    end("two"),
    { kind: "delta", messageId: "final", text: "Answer" },
    end("one"),
    { kind: "done", summary: "ok", atMs: 5100 },
  );
  expect(rows.slice(1)).toMatchObject([
    {
      role: "header",
      history: [
        { kind: "commentary", text: "Checking" },
        { kind: "call", result: "one" },
        { kind: "thought", text: "Reviewing" },
        { kind: "commentary", text: "Almost done" },
        { kind: "call", result: "two" },
      ],
    },
    { role: "assistant", text: "Answer" },
  ]);
});

test("a replayed sibling message neither splits streaming text nor folds away at completion", () => {
  const message = {
    kind: "sibling",
    sender: "api",
    senderTitle: "API",
    recipient: "form",
    text: "Use orderId",
    messageId: "msg",
    atMs: 123,
  } as const;
  const events: Activity[] = [
    { kind: "user", text: "Start" },
    { kind: "delta", text: "Hel" },
    message,
    { kind: "delta", text: "lo" },
    { kind: "done", summary: "OK" },
  ];
  const entries = events.map((activity, i) => ({ position: i + 1, activity }));
  expect(project(entries.slice(0, 3)).working).toBe(true);
  const result = project([...entries, ...entries.slice(2)]);
  expect(result.rows.slice(2)).toMatchObject([
    { role: "assistant", text: "Hello" },
    { role: "sibling", sender: "api" },
  ]);
  expect(result.working).toBe(false);
  expect(turn({ kind: "failure", text: "Stopped" }, message).at(-1)?.role).toBe("sibling");
});

test("automatic compaction progress resolves outside the folded turn", () => {
  const start = { kind: "compacting" } as const;
  expect(turn(start).at(-1)).toMatchObject({
    role: "compaction",
    text: "Compacting context automatically…",
  });
  const rows = turn(
    start,
    { kind: "compacted", manual: false },
    { kind: "usage", used: 250 },
    { kind: "delta", text: "Still here" },
    { kind: "done", summary: "ok" },
  );
  expect(rows.map((row) => row.role)).toEqual(["user", "header", "compaction", "assistant"]);
  expect(rows.at(-1)).toMatchObject({ text: "Still here" });
});
