import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { furnish } from "./index";

vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return { ...fs, rmSync: vi.fn(fs.rmSync) };
});

test("cleanup failure cannot turn an installed checkout into a failed choice", async () => {
  const home = mkdtempSync(join(tmpdir(), "spindle-cleanup-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: home, stdio: "ignore" });
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    git("init", "-b", "main", "seed");
    git(
      "-C",
      "seed",
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.test",
      "commit",
      "--allow-empty",
      "-m",
      "Initial",
    );
    git("clone", "--bare", "seed", "acme/api.git");
    const reserve = vi.fn();
    vi.mocked(rmSync).mockImplementationOnce(() => {
      throw Error("Cleanup blocked");
    });
    const result = await furnish(home, home, "acme/api", "demo", reserve);
    expect(result.repo).toBe("acme/api");
    expect(reserve).toHaveBeenCalledOnce();
    expect(existsSync(join(home, "acme--api/.git"))).toBe(true);
    expect(warning).toHaveBeenCalledOnce();
  } finally {
    warning.mockRestore();
    rmSync(home, { recursive: true, force: true });
  }
});
