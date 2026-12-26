import { mkdtempSync, rmSync } from "node:fs";
import { expect, test } from "vitest";
import { openStore } from "./index";

test("literal cross-task phrases survive restart, appended turns, forks and deletion", () => {
  const dir = mkdtempSync("/tmp/7c-");
  let store = openStore(`${dir}/db`);
  try {
    const a = store.begin('Check "retry budget" OR Noël 🌿');
    const b = store.begin("Billing");
    store.append(a, { kind: "done", summary: "OK" });
    store.append(b, { kind: "delta", text: "Retry " });
    expect(store.historySearch("retry budget")).toHaveLength(1);
    store.append(b, { kind: "delta", text: "budget" });
    store.append(b, { kind: "tool", name: "shell", result: "secret tool output" });
    store.append(b, { kind: "delta", text: "Finished." });
    store.append(b, { kind: "done", summary: "OK" });
    store.mark(b, true);
    store.close();
    store = openStore(`${dir}/db`);
    expect(store.historySearch("retry budget")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ thread: a, position: 1 }),
        expect.objectContaining({ thread: b, position: 2, settled: true, match: "Retry budget" }),
      ]),
    );
    for (const term of ['"retry budget" OR', "NOËL", "🌿", "ë", "OR"])
      expect(store.historySearch(term)).toHaveLength(1);
    expect(store.historySearch("secret tool")).toEqual([]);
    expect(store.historySearch("retry OR budget")).toEqual([]);
    store.begin("İ test price ΑΣΑ");
    expect(store.historySearch("test")[0].match).toBe("test");
    expect(store.historySearch("ΑΣ")[0].match).toBe("ΑΣ");
    expect(store.historySearch(".*")).toEqual([]);
    store.begin("New retry budget", a);
    store.append(a, { kind: "done", summary: "OK" });
    expect(store.historySearch("retry budget")).toHaveLength(3);
    store.fork("copy", a, "Copy", false);
    expect(store.historySearch("retry budget")).toHaveLength(5);
    store.purgeTask(store.thread(b).task);
    expect(store.historySearch("retry budget")).toHaveLength(4);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("internal sibling continuation prompts are never search results", () => {
  const store = openStore(":memory:");
  try {
    const id = store.begin("Visible question");
    store.append(id, { kind: "done", summary: "done" });
    store.append(id, {
      kind: "user",
      text: "Private continuation instruction",
      questionTurn: true,
    });
    expect(store.historySearch("continuation")).toEqual([]);
  } finally {
    store.close();
  }
});
