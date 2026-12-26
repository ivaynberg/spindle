import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";

test("archived task deletion shares confirmation across overview and Commands", async ({
  page,
}) => {
  const home = mkdtempSync("/tmp/sp7h-e2e-");
  execFileSync(process.execPath, ["--import", "tsx", "e2e/history-seed.mts", home]);
  const db = new DatabaseSync(`${home}/spindle.sqlite`);
  db.exec("UPDATE tasks SET archived=1 WHERE completed_at IS NOT NULL");
  db.close();
  const child = spawn(process.execPath, ["--import", "tsx", "apps/server/index.ts"], {
    env: { ...process.env, SPINDLE_HOME: home, SPINDLE_PORT: process.env.DELETE_PORT ?? "17489" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const url = String((await once(child.stdout, "data"))[0]).trim();
    await page.goto(url);
    const commands = page.getByRole("button", { name: /^Commands/ });
    const query = page.getByRole("dialog").getByRole("combobox");
    await commands.click();
    await query.fill("Billing migration");
    await page.getByRole("option", { name: /Archived task/ }).click();
    await page.getByRole("button", { name: "Delete task", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Tool results · 1");
    await expect(dialog.getByText("Cancel")).toBeFocused();
    await page.keyboard.press("Escape");
    await commands.click();
    await query.fill("Delete task");
    await page.getByRole("option", { name: /Delete task/ }).click();
    await expect(dialog).toContainText("Billing migration");
    await dialog.getByText("Delete task permanently").click();
    await expect(page.getByText(/Local cleanup complete/)).toBeVisible();
    await page.reload();
    await commands.click();
    await query.fill("three attempts");
    await expect(dialog).toContainText("No matches");
    await query.fill("retry budget");
    await expect(page.getByRole("option").first()).toContainText("retry budget");
  } finally {
    child.kill();
    rmSync(home, { recursive: true, force: true });
  }
});
