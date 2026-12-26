import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { expect, test, vi } from "vitest";
import { readRequest } from "./framing";
import { bridge } from "./index";

test("split UTF-8 and a separate newline dispatch once, then release the stream", () => {
  const socket = new PassThrough();
  const dispatch = vi.fn();
  readRequest(socket, dispatch);
  const json = '{"args":["repo","search","café"]}';
  for (const byte of Buffer.from(json)) socket.write(Buffer.of(byte));
  expect(dispatch).not.toHaveBeenCalled();
  socket.write("\n");
  expect(socket.isPaused()).toBe(true);
  socket.resume();
  socket.write("more\n");
  expect(dispatch.mock.calls).toEqual([[`${json}\n`]]);
  socket.destroy();
});

test("the request limit includes the final newline", () => {
  for (const length of [8192, 8193]) {
    const socket = new PassThrough();
    const dispatch = vi.fn();
    readRequest(socket, dispatch);
    socket.write("x".repeat(length - 1));
    socket.write("\n");
    expect(socket.destroyed).toBe(length > 8192);
    expect(dispatch).toHaveBeenCalledTimes(length === 8192 ? 1 : 0);
    socket.destroy();
  }
});

test("disconnect before newline leaves no checkout, reconnect executes furnish once", async () => {
  const home = mkdtempSync("/tmp/spindle-frame-");
  const register = vi.fn();
  const notify = vi.fn();
  const thread = vi.fn(() => ({
    id: "fix",
    title: "Fix tax rounding",
    task: "invoice",
    taskTitle: "Invoice accuracy",
    repos: [],
  }));
  const service = bridge(home, { thread, register, taskThreads: () => [] }, notify);
  try {
    const seed = join(home, "seed");
    execFileSync("git", ["init", "-qb", "main", seed]);
    execFileSync("git", [
      "-C",
      seed,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.test",
      "commit",
      "-qm",
      "base",
      "--allow-empty",
      "--no-gpg-sign",
    ]);
    execFileSync("git", [
      "clone",
      "-q",
      "--bare",
      seed,
      join(home, "repositories/atlas/billing.git"),
    ]);
    await service.start("fix");
    const cwd = service.workspace("fix");
    const token = readFileSync(join(cwd, ".spindle/key"), "utf8");
    const json = JSON.stringify({ token, args: ["repo", "furnish", "atlas/billing", "fix/tax"] });
    async function exchange(input: string) {
      const socket = connect(join(cwd, ".s"));
      socket.end(input);
      let reply = "";
      for await (const chunk of socket) reply += chunk;
      return reply;
    }
    for (const fragment of [json.slice(0, -12), json]) {
      expect(await exchange(fragment)).toBe("");
      expect(thread).not.toHaveBeenCalled();
      expect(register).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
      expect(existsSync(join(cwd, "atlas--billing"))).toBe(false);
    }
    expect(JSON.parse(await exchange(`${json}\n`))).toMatchObject({
      value: { repo: "atlas/billing", branch: "fix/tax", path: "atlas--billing" },
    });
    expect(register).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(existsSync(join(cwd, "atlas--billing/.git"))).toBe(true);
  } finally {
    service.close();
    rmSync(home, { recursive: true, force: true });
  }
});
