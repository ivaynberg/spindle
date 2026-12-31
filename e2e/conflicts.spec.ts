import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test("conflict comparison handles private commits, edits, missing checkout and opt-out", async ({
  page,
}) => {
  const home = mkdtempSync("/tmp/sp-cf-");
  const { second } = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "e2e/conflicts-seed.mts", home], {
      encoding: "utf8",
    }),
  );
  const cwd = join(home, "w", second.replaceAll("-", "").slice(0, 20), "acme--web");
  const index = join(cwd, ".git/index");
  const before = readFileSync(index);
  const server = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: {
      PATH: process.env.PATH,
      HOME: home,
      SPINDLE_HOME: home,
      SPINDLE_PORT: process.env.CONFLICT_PORT ?? "17442",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await page.clock.install();
    await page.goto(String((await once(server.stdout, "data"))[0]).trim());
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.getByRole("link", { name: "Add theme selector", exact: true }).click();
    const firstScan = page.waitForRequest((r) => r.url().includes("/api/conflicts"));
    await button("1 possible conflict").click();
    await expect(page.getByText("Possible conflict · line 2")).toBeVisible();
    await expect(page.locator(".conflict-view")).toContainText("ThemePicker");
    await expect(page.locator(".conflict-view")).toContainText("GeneralSettings");
    await expect(button("View thread · Add theme selector")).toBeVisible();
    await expect(page.locator(".conflict-view pre .add small").first()).toHaveText("2");
    await button("Side by side").click();
    await expect(page.locator(".conflict-view .split")).toBeVisible();
    expect(readFileSync(index)).toEqual(before);
    renameSync(cwd, `${cwd}-away`);
    await button("Refresh").click();
    await expect(page.getByText(/Scan incomplete/)).toBeVisible();
    renameSync(`${cwd}-away`, cwd);
    await button("Retry").click();
    await expect(page.getByText("Possible conflict · line 2")).toBeVisible();
    await button("Close comparison").click();
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Show possible conflicts");
    await page.getByRole("option", { name: /Show possible conflicts/ }).click();
    await page.setViewportSize({ width: 390, height: 780 });
    await expect(page.getByText("Possible conflict · line 2")).toBeVisible();
    writeFileSync(join(cwd, "src/Settings.tsx"), "<NewPanel>\n  <Preferences />\n</Panel>\n");
    await page.clock.fastForward(31000);
    await expect(page.getByText(/No overlapping edits found/)).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await button("Settings").click();
    await button("Experimental").click();
    await page.getByLabel("Conflict Prediction", { exact: true }).selectOption("off");
    await button("Save changes").click();
    await expect(page.locator(".conflict-view")).toHaveCount(0);
    await expect(page.locator("#conflict-trigger")).toHaveCount(0);
    const disabled = await page.request.fetch(await firstScan);
    expect(disabled.ok()).toBe(false);
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Show possible conflicts");
    await expect(page.getByRole("option", { name: /Show possible conflicts/ })).toHaveCount(0);
  } finally {
    server.kill();
    await once(server, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
