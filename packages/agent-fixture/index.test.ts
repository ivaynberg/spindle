import { activity } from "@spindle/session-events";
import { expect, test } from "vitest";
import { simulate } from "./index";

test("fixture is deterministic and ends with a summary", () => {
  const events = simulate("test");
  expect(events.map((e) => activity.parse(e))).toEqual(simulate("test"));
  expect(events.at(-1)).toEqual({ kind: "done", summary: "test" });
});
