import { execFileSync } from "node:child_process";
import { expect, test, vi } from "vitest";
import { clientPath, workspaceInstructions } from "./index";

test("shares the complete bundled help across provider sessions", async () => {
  const pending = workspaceInstructions();
  expect(workspaceInstructions()).toBe(pending);
  const help = execFileSync(process.execPath, [clientPath, "--help"], { encoding: "utf8" });
  expect(help).toContain("spindle repo furnish OWNER/REPO");
  expect(await pending).toContain(help.trim());
});

test("keeps repository guidance when the help process fails", async () => {
  vi.resetModules();
  vi.doMock("node:child_process", () => ({
    execFile: () => {
      throw Error("unavailable");
    },
  }));
  try {
    const cli = await import("./index");
    const text = await cli.workspaceInstructions();
    for (const phrase of [
      "spindle repo status",
      "spindle repo search NAME",
      "spindle repo furnish OWNER/REPO",
      "git worktree add",
      "Add repository",
      "Never push to GitHub",
    ])
      expect(text).toContain(phrase);
    expect(text).not.toContain("Spindle CLI reference");
  } finally {
    vi.doUnmock("node:child_process");
    vi.resetModules();
  }
});
