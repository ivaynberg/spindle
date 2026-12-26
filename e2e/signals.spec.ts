import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

test("batched PR signals, polling settings, drafts and retry", async ({ page }) => {
  test.setTimeout(60000);
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "tools/demo-5a.mjs", "14976", "--pulls", "--events"],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  try {
    const [data] = await once(child.stdout, "data");
    const { url, id, home } = JSON.parse(String(data));
    const checkout = join(home, "w", id.replaceAll("-", "").slice(0, 20), "acme--web");
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: checkout, encoding: "utf8" });
    const initialHead = git("rev-parse", "HEAD");
    const before = git("status", "--porcelain");
    await openSession(page, url);
    await page.goto(new URL(`/thread/${id}`, url).href);
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    await click("Settings");
    await click("GitHub");
    const interval = page.getByLabel("Poll pull requests");
    await interval.selectOption("0");
    await click("Save changes");
    await expect(interval).toHaveCount(0);
    await page.reload();
    await click("Settings");
    await click("GitHub");
    await expect(interval).toHaveValue("0");
    await click("Cancel");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Show task pull requests");
    await page.keyboard.press("Enter");
    await expect(page.locator("#pull-heading")).toBeFocused();
    await click("Refresh");
    const failure = page.locator(".pr-status.failure");
    await failure.click();
    await click("Resolve in current thread");
    const input = page.locator("section textarea").first();
    await expect(input).toHaveValue(/run918/);
    await failure.click();
    await click("Resolve in current thread");
    await expect(page.locator("dialog[open]")).toContainText("Finish the current draft");
    await page.keyboard.press("Escape");
    await click("Cancel draft");
    await expect(input).toHaveValue("");
    await expect(page.locator(".pr-toast")).toContainText("Checks failed");
    await click("Dismiss notification");
    await expect(page.locator(".pr-toast")).toContainText("Review comment left");
    await click("Dismiss notification");
    writeFileSync(join(home, "offline"), "");
    await click("Refresh");
    await expect(page.locator(".pulls")).toContainText("Reconnect");
    await expect(failure).toBeVisible();
    rmSync(join(home, "offline"));
    writeFileSync(join(home, "passed"), "");
    await click("Reconnect");
    await expect(failure).toHaveCount(0);
    await expect(page.locator(".passed")).toContainText("Checks passed");
    expect(readFileSync(join(home, "reads"), "utf8")).toContain('["acme/web-192","acme/web-184"]');
    await page.locator(".pr-status").click();
    await expect(page.locator("dialog[open]")).toContainText("export.ts:86");
    await expect(page.locator("dialog[open]")).toContainText("preserve leading zeros");
    await click("Respond in a new thread");
    await expect(input).toHaveValue(/discussion_r1/);
    await expect(input).not.toHaveValue(/preserve leading zeros/);
    await expect(page.locator("#draft-task")).toHaveValue("Export orders as CSV");
    expect(git("rev-parse", "HEAD")).toBe(initialHead);
    expect(git("status", "--porcelain")).toBe(before);
    await expect(page.locator(".pr-toast")).toHaveCount(0);
    expect(existsSync(join(home, "pushes"))).toBe(false);
    expect(existsSync(join(home, "creates"))).toBe(false);
  } finally {
    const exit = once(child, "exit");
    child.kill();
    await exit;
  }
});
