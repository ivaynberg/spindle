import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("pin in both modes, recover a failed reorder and navigate via shortcuts", async ({ page }) => {
  const home = mkdtempSync("/tmp/sp8a-");
  execFileSync(process.execPath, ["--import", "tsx", "e2e/pins-seed.mts", home]);
  const child = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: { ...process.env, SPINDLE_HOME: home, SPINDLE_PORT: process.env.PINS_PORT ?? "15788" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await page.goto(String((await once(child.stdout, "data"))[0]).trim());
    const button = (name: RegExp) => page.getByRole("button", { name });
    const links = page.locator(".pinned a");
    const counts = page.locator(".attention .group:not(.pinned) h3 span");
    await expect(counts).toHaveText(["2"]);
    await button(/^Pin thread · Check/).click();
    await button(/Group by task/).click();
    await button(/^Pin task · Checkout/).click();
    await expect(links).toHaveCount(2);
    await page.setViewportSize({ width: 390, height: 850 });
    await page.route("**/api/editPin*", (r) => r.abort(), { times: 1 });
    await button(/^Move Checkout reliability up/).click();
    const alert = page.getByRole("alert").filter({ hasText: "Couldn’t save pins" });
    const retry = alert.getByRole("button", { name: "Retry", exact: true });
    await expect(retry).toBeInViewport({ ratio: 1 });
    await expect(alert.getByRole("button", { name: "Dismiss", exact: true })).toBeInViewport({
      ratio: 1,
    });
    await expect(links.first()).toContainText("Check for duplicate");
    await retry.click();
    await expect(links.first()).toContainText("Checkout reliability");
    await page.setViewportSize({ width: 1280, height: 850 });
    await page.reload();
    await expect(button(/Group by thread/)).toBeVisible();
    await expect(links.first()).toContainText("Checkout reliability");
    await expect(counts).toHaveText(["2"]);
    async function command(label: string) {
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("combobox", { name: "Search commands" }).fill(label);
      await page.locator("#choices button").filter({ hasText: label }).first().click();
    }
    await links.first().click();
    await expect(page).toHaveURL(/\/task\//);
    await command("Unpin task");
    await expect(links).toHaveCount(1);
    await command("Pin task");
    await expect(links).toHaveCount(2);
    await links.first().click();
    await expect(page).toHaveURL(/\/thread\//);
    await command("Unpin thread");
    await expect(links).toHaveCount(1);
    await command("Pin thread");
    await expect(links).toHaveCount(2);
    await expect(counts).toHaveText(["2"]);
    await button(/Thread actions/).click();
    await button(/Snooze for 1 hour/).click();
    await expect(links.last()).toContainText("Snoozed");
    await button(/Group by thread/).click();
    await expect(counts).toHaveText(["1", "1"]);
  } finally {
    child.kill();
    await once(child, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
