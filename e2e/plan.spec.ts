import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test("answer delivery without reopening, inspect and approve from palette", async ({ page }) => {
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "tools/demo-5a.mjs", "14761", "--plan", "--question"],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  try {
    const { url, task, home } = JSON.parse(String((await once(child.stdout, "data"))[0]));
    await page.goto(url);
    await page.locator("nav a").filter({ hasText: "Needs input" }).click({ timeout: 8000 });
    await page.keyboard.press("Alt+ArrowDown");
    await page.getByLabel("Your answer").fill("yes");
    await page.getByText("Send answer").click();
    await expect(page.locator(".delivery-graph line")).toHaveCount(4);
    await page.getByText("Approve revision 1").click();
    await expect(page.locator("article")).toContainText("Approved revision 1");
    await expect(page.locator("#order-heading")).toBeFocused();
    await page.goto(new URL(`/task/${task}`, url).href);
    await expect(page.getByRole("link", { name: /Delivery conversation/ })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Open delivery");
    await expect(page.getByRole("option", { name: /Open delivery/ })).toBeVisible();
    await page.getByRole("combobox", { name: "Search commands" }).press("Enter");
    await expect(page.locator("article")).toContainText("Approved revision 1");
    await page.reload();
    await expect(page.locator("article")).toContainText("Approved revision 1");
    const web = join(home, "web.json");
    async function change(title: string) {
      const rows = JSON.parse(readFileSync(web, "utf8"));
      rows.find((row: { number: number }) => row.number === 96).title = title;
      writeFileSync(web, JSON.stringify(rows));
      await page
        .getByRole("link", { name: /Task overview/ })
        .first()
        .click();
      const refresh = page.getByRole("button", { name: "Refresh", exact: true });
      await refresh.click();
      await expect(page.locator(".task-overview")).toContainText(title);
      await page.getByRole("link", { name: /Delivery conversation/ }).click();
    }
    await change("Cycle requires #99");
    await expect(page.locator("article")).toContainText("Dependency cycle");
    await expect(page.locator("#inspector")).toContainText("Saved revision 1");
    await change("Missing requires #404");
    await expect(page.locator("article")).toContainText("Missing prerequisite");
    await change("Updated menu requires #82");
    await expect(page.locator("#inspector")).toContainText("Approval expired");
    await expect(page.locator(".plan-row").filter({ hasText: "Updated menu" })).toContainText(
      "Requires acme/api #82",
    );
    await page.getByText("Approve revision 2").click();
    await expect(page.locator("article")).toContainText("Approved revision 2");
    expect(existsSync(join(home, "pushes"))).toBe(false);
    await page.setViewportSize({ width: 390, height: 760 });
    await page.getByRole("button", { name: "Review plan" }).click();
    await expect(page.locator("#inspector")).toContainText("Approved");
  } finally {
    child.kill();
  }
});
