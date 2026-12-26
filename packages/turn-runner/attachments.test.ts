import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { deliver } from "./attachments";

test("workspace delivery rejects redirected directories and never overwrites existing paths", () => {
  const cwd = mkdtempSync("/tmp/spindle-deliver-");
  const bin = join(cwd, ".spindle");
  const id = randomUUID();
  const send = () =>
    deliver(
      cwd,
      { kind: "user", text: "check", attachments: [{ id, name: "../invoice.csv", size: 1 }] },
      () => Buffer.from("1"),
    );
  try {
    symlinkSync(cwd, bin);
    expect(send).toThrow();
    rmSync(bin);
    mkdirSync(bin);
    expect(send()).toContain(`.spindle/${id}.csv`);
    expect(readFileSync(join(bin, `${id}.csv`), "utf8")).toBe("1");
    expect(send).toThrow();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
