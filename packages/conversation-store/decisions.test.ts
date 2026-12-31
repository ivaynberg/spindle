import { expect, test } from "vitest";
import { openStore } from "./index";

test("decisions are scoped, validated and resolved atomically with a single reply turn", () => {
  const s = openStore(":memory:");
  try {
    const a = s.begin("Export"),
      b = s.begin("Import");
    s.scheduling.claim(new Set([a, b]));
    const ask = (key: string) =>
      s.decisions.ask(a, JSON.stringify({ key, question: "Which orders?" }));
    expect(() => ask("scope")).toThrow("disabled");
    s.experimental.update({ ...s.experimental.settings(), decisionInbox: true });
    expect(() =>
      s.decisions.ask(a, JSON.stringify({ key: "scope", question: "?", recommended: 0 })),
    ).toThrow();
    const receipt = ask("scope");
    expect(s.decisions.list().questions).toHaveLength(1);
    expect(ask("scope")).toEqual(receipt);
    expect(() => ask("second")).toThrow("pending");
    const id = String(receipt.id);
    const reply = (thread: string) =>
      s.begin("Answer", thread, undefined, undefined, undefined, undefined, undefined, [], [], [], {
        source: "user",
        decision: { id, answer: "All" },
      });
    expect(() => reply(a)).toThrow();
    expect(s.decisions.get(id).answer).toBeNull();
    for (const t of [a, b]) s.append(t, { kind: "done", summary: "Done" });
    expect(() => reply(b)).toThrow();
    s.experimental.update({ ...s.experimental.settings(), decisionInbox: false });
    expect(s.decisions.list().questions).toEqual([]);
    expect(s.decisions.list(b).questions).toEqual([]);
    expect(s.decisions.list(a).questions).toHaveLength(1);
    reply(a);
    s.append(a, { kind: "done", summary: "Done" });
    expect(() => reply(a)).toThrow();
    expect(s.decisions.get(id).answer).toBe("All");
  } finally {
    s.close();
  }
});
