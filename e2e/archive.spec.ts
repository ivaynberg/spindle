import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";

test("archive in Commands, search across both sidebar modes, reopen and save a delay", async ({
  page,
}) => {
  const child = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      "tools/demo-5a.mjs",
      process.env.ARCHIVE_PORT ?? "15477",
      "--pulls",
      "--delivery",
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  try {
    const { url } = JSON.parse(String((await once(child.stdout, "data"))[0]));
    await page.goto(url);
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
    const nav = page.locator("nav");
    await nav.getByText("Update setup notes", { exact: true }).click();
    await expect(page.getByRole("button", { name: "Archive task" })).toBeVisible();
    await page.getByRole("button", { name: /^Commands/ }).click();
    await page.getByRole("combobox").first().fill("Archive task");
    await page.getByRole("option", { name: /Archive task/ }).click();
    for (const mode of ["task", "thread"]) {
      await expect(nav).not.toContainText("Update setup notes");
      await click(`Group by ${mode} ⇄`);
    }
    await click("Search history");
    await page.getByPlaceholder("Search messages across all tasks").fill("setup notes");
    await expect(page.locator(".history-hit")).toContainText("Archived");
    await expect(page.locator(".history-hit .task-badge")).toHaveAttribute("data-label", "UN");
    await page.locator(".history-hit").click();
    await expect(page.locator(".archive-bar")).toContainText("Archived");
    await click("Reopen thread");
    await expect(nav).toContainText("Update setup notes");
    await click("Settings");
    await click("History");
    await page.getByLabel("Archive completed tasks").selectOption("auto");
    const days = page.getByLabel("Days since completion");
    await days.fill("0");
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await days.fill("3");
    await click("Save changes");
    await page.reload();
    await click("Settings");
    await click("History");
    await expect(days).toHaveValue("3");
  } finally {
    child.kill();
  }
});

test("startup archives an overdue task and name reuse requires a new title on reopen", async ({
  page,
}) => {
  const home = mkdtempSync("/tmp/sp7g-");
  const { a, b } = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "e2e/history-seed.mts", home], {
      encoding: "utf8",
    }),
  );
  const db = new DatabaseSync(`${home}/spindle.sqlite`);
  db.exec(
    "UPDATE archive_policy SET days=1; UPDATE tasks SET completed_at=1 WHERE completed_at IS NOT NULL",
  );
  db.close();
  const child = spawn(process.execPath, ["--import", "tsx", "apps/server/index.ts"], {
    env: { ...process.env, SPINDLE_HOME: home, SPINDLE_PORT: process.env.ARCHIVE_PORT ?? "15478" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const url = new URL(String((await once(child.stdout, "data"))[0]).trim());
    await page.goto(url.href);
    await expect(page.locator("nav")).toContainText("Keep the retry");
    await expect(page.locator("nav")).not.toContainText("Invoice exports");
    const reuse = await page.request.post(`${url.origin}/api/action`, {
      data: { id: a, op: "task", value: "BILLING migration" },
      headers: {
        Authorization: await page.evaluate(() => `Bearer ${localStorage.spindleSession}`),
      },
    });
    expect(reuse.ok()).toBe(true);
    await page.getByRole("button", { name: /^Commands/ }).click();
    await page.getByRole("dialog").getByRole("combobox").fill("three attempts");
    await page.getByRole("option", { name: /Archived/ }).click();
    await expect(page).toHaveURL(new RegExp(`${b}$`));
    const reopen = page.locator(".archive-bar button");
    await reopen.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Reopen thread" })).toBeDisabled();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await reopen.click();
    await dialog.getByRole("textbox").fill("Billing follow-up");
    await dialog.getByRole("button", { name: "Reopen thread" }).click();
    await expect(page.locator("nav")).toContainText("Invoice exports");
    await expect(page.locator("aside")).toContainText("Billing follow-up");
  } finally {
    const exit = once(child, "exit");
    child.kill();
    await exit;
    rmSync(home, { recursive: true, force: true });
  }
});
