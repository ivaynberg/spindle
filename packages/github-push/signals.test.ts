import { expect, test } from "vitest";
import { graphqlData, RateLimited } from "./pulls";

test("read-only batches retain complete nodes and reject unscoped or throttled errors", () => {
  const data = { nodes: [{ id: "one" }, { id: "two" }] };
  const result = JSON.stringify({ data, errors: [{ path: ["nodes", 1, "reviews"] }] });
  expect(graphqlData(result, true).nodes).toEqual([{ id: "one" }, null]);
  expect(() => graphqlData(result, false)).toThrow();
  expect(() =>
    graphqlData(JSON.stringify({ data, errors: [{ message: "unknown" }] }), true),
  ).toThrow();
  expect(() =>
    graphqlData(JSON.stringify({ data, errors: [{ type: "RATE_LIMITED" }] }), true),
  ).toThrow(RateLimited);
});
