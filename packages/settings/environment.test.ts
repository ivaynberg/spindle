import { expect, test } from "vitest";
import { matchesEnvironment, parseEnvironment } from "./index";

test("rules are names and globs only, with one canonical full access rule", () => {
  expect(parseEnvironment("  ")).toEqual([]);
  expect(parseEnvironment("AWS_**, x, x, *_KEY")).toEqual(["AWS_*", "x", "*_KEY"]);
  expect(parseEnvironment("USER, **")).toEqual(["*"]);
  for (const invalid of ["TOKEN=secret", "A,B!", "a b", "1", "A,,B", "?", "A\nB", "A".repeat(4097)])
    expect(parseEnvironment(invalid)).toBeUndefined();
});
test("glob matching is anchored, literal, case sensitive and never overlaps", () => {
  for (const [name, pattern] of [
    ["AWS_", "AWS_*"],
    ["A_X_TOKEN", "*_TOKEN"],
    ["ABC", "A*B*C"],
    ["ABCD", "*BC*"],
    ["GITHUB_TOKEN", "*"],
    ["X", "X"],
  ])
    expect(matchesEnvironment(name, pattern)).toBe(true);
  for (const [name, pattern] of [
    ["a", "A"],
    ["ABA", "AB*BA"],
    ["BA", "A*"],
    ["A_B", "A"],
    ["AB", "*B*A*"],
    ["XABC", "*AB"],
  ])
    expect(matchesEnvironment(name, pattern)).toBe(false);
});
