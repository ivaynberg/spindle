import { expect, test } from "vitest";
import { defaults, organization, readPreferences } from "./index";

test("validate login and ignore unsupported stored values independently", () => {
  expect(organization(" Foo-123 ")).toBe("foo-123");
  for (const invalid of [
    "a--b",
    "abc-",
    "-a",
    "owner/repo",
    "x".repeat(40),
    "https://github.com/org",
  ])
    expect(organization(invalid)).toBeUndefined();
  expect(readPreferences((k) => (k === "agent" ? "claude" : "constructor"))).toEqual({
    ...defaults,
    agent: "claude",
  });
});

test("stop can be disabled and cannot steal palette or waiting shortcuts", () => {
  expect(readPreferences((k) => (k === "stopTurn" ? "off" : null)).stopTurn).toBe("off");
  expect(readPreferences((k) => (k === "stopTurn" ? "Mod+K" : null)).stopTurn).toBe("Escape");
  expect(
    readPreferences((k) => (k === "stopTurn" ? "Alt+J" : k === "nextWaiting" ? "KeyJ" : null))
      .stopTurn,
  ).toBe("Escape");
});
