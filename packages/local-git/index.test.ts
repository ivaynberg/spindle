import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { furnish, serialize } from "./index";

test("maintenance serializes by repository and recovers after failure", async () => {
  const lock = serialize();
  const order: number[] = [];
  await Promise.allSettled([
    lock("a", async () => {
      order.push(1);
      await Promise.resolve();
      order.push(2);
      throw Error();
    }),
    lock("a", async () => {
      order.push(3);
    }),
  ]);
  expect(order).toEqual([1, 2, 3]);
});

test("revoking trust while cloning discards the staged repository", async () => {
  const root = mkdtempSync(join(tmpdir(), "spindle-revoke-"));
  try {
    writeFileSync(join(root, "gh"), '#!/bin/sh\nexec git init --bare "$4"\n', { mode: 0o755 });
    vi.stubEnv("PATH", `${root}:${process.env.PATH}`);
    const canClone = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    await expect(
      furnish(root, root, "example/app", "test", () => {}, undefined, undefined, canClone),
    ).rejects.toThrow("no longer trusted");
    expect(canClone).toHaveBeenCalledTimes(2);
    expect(readdirSync(join(root, "example"))).toEqual([]);
    expect(readdirSync(root).filter((s) => s.startsWith(".stage-"))).toEqual([]);
  } finally {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});
