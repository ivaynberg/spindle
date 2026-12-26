import { expect, test, vi } from "vitest";
import { steering } from "./steering";

test("only the matching acknowledgement settles a steer after completion", async () => {
  const send = vi.fn();
  const session = steering(send);
  session.open("thread", "first");
  const result = session.request("one");
  expect(() => session.request("duplicate")).toThrow();
  const { id } = send.mock.calls[0][0];
  session.finish();
  session.reply({ id: "other", result: { turnId: "first" } });
  expect(session.waiting).toBe(true);
  session.reply({ id, result: { turnId: "first" } });
  await expect(result).resolves.toBe(true);
  expect(session.ready).toBe(false);
  session.open("thread", "second");
  const wrong = session.request("two");
  session.reply({ id: send.mock.calls[1][0].id, result: { turnId: "first" } });
  await expect(wrong).rejects.toThrow("unknown");
});
