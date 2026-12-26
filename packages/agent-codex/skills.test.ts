import { expect, test, vi } from "vitest";
import { skills } from "./skills";

test("only the latest workspace response can map a skill, including during recovery", async () => {
  const send = vi.fn();
  const catalog = skills("/work", send, vi.fn());
  catalog.refresh();
  const result = {
    data: [
      { cwd: "/other", skills: [{ enabled: true, name: "foreign", path: "/elsewhere" }] },
      {
        cwd: "/work",
        skills: [
          { enabled: false, name: "disabled", path: "x" },
          { enabled: true, name: "audit", path: "/work/a" },
          { enabled: true, name: "audit", path: "/work/b" },
        ],
      },
    ],
  };
  const input = catalog.input("history\n/audit file", "/audit file");
  catalog.observe({ method: "skills/changed" });
  expect(send).toHaveBeenLastCalledWith({
    method: "skills/list",
    id: -2,
    params: { cwds: ["/work"], forceReload: true },
  });
  catalog.observe({ id: -1, result });
  expect(catalog.snapshot().loading).toBe(true);
  catalog.observe({ id: -2, result });
  expect(catalog.snapshot().names).toEqual(["audit"]);
  expect(await input).toEqual([
    { type: "text", text: "history\n$audit file", text_elements: [] },
    { type: "skill", name: "audit", path: "/work/a" },
  ]);
  expect(await catalog.input("/audit/foo", "/audit/foo")).toEqual([
    { type: "text", text: "/audit/foo", text_elements: [] },
  ]);
  catalog.refresh();
  catalog.observe({ id: -3, error: { message: "failed" } });
  expect(catalog.snapshot()).toEqual({ names: [], failed: true, loading: false });
  catalog.close();
});
test("timeout does not block ordinary messages or accept late responses", async () => {
  vi.useFakeTimers();
  try {
    const catalog = skills("/work", vi.fn(), vi.fn());
    catalog.refresh();
    expect(await catalog.input("plain", "plain")).toHaveLength(1);
    vi.advanceTimersByTime(10001);
    catalog.observe({ id: -1, result: { data: [{ cwd: "/work", skills: [] }] } });
    expect(catalog.snapshot().failed).toBe(true);
    catalog.close();
  } finally {
    vi.useRealTimers();
  }
});

test("a missed notification is recovered on demand without flooding the provider", async () => {
  vi.useFakeTimers();
  try {
    const send = vi.fn();
    const catalog = skills("/work", send, vi.fn());
    catalog.refresh();
    catalog.observe({ id: -1, result: { data: [{ cwd: "/work", skills: [] }] } });
    await catalog.read();
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3000);
    const queries = [catalog.read(), catalog.read()];
    expect(send).toHaveBeenCalledTimes(2);
    catalog.observe({
      id: -2,
      result: { data: [{ cwd: "/work", skills: [{ name: "new", path: "/new", enabled: true }] }] },
    });
    for (const q of queries) expect((await q).names).toEqual(["new"]);
    catalog.close();
  } finally {
    vi.useRealTimers();
  }
});
test("repeated changes cannot extend the deadline for a waiting turn", async () => {
  vi.useFakeTimers();
  try {
    const catalog = skills("/work", vi.fn(), vi.fn());
    catalog.refresh();
    const input = catalog.input("/audit", "/audit");
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(3000);
      catalog.observe({ method: "skills/changed" });
    }
    vi.advanceTimersByTime(1000);
    expect(catalog.snapshot().failed).toBe(true);
    expect(await input).toEqual([{ type: "text", text: "/audit", text_elements: [] }]);
    catalog.close();
  } finally {
    vi.useRealTimers();
  }
});
