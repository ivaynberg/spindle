import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

for (const action of ["Reopen", "Replace", "Abandon"])
  test(`Closed PR · ${action}`, async ({ page }) => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "tools/demo-5a.mjs", "14764", "--plan", "--eligibility", "--recovery"],
      { stdio: ["ignore", "pipe", "inherit"] },
    );
    try {
      const { url, task, home } = JSON.parse(String((await once(child.stdout, "data"))[0]));
      function update(number: number, patch: Record<string, unknown>) {
        const file = join(home, number === 82 ? "api.json" : "web.json");
        const rows = JSON.parse(readFileSync(file, "utf8"));
        Object.assign(
          rows.find((r: { number: number }) => r.number === number),
          patch,
        );
        writeFileSync(file, JSON.stringify(rows));
      }
      await openSession(page, url);
      await page.goto(new URL(`/task/${task}`, url).href);
      const refresh = page.getByRole("button", { name: "Refresh", exact: true });
      await refresh.click();
      const row = (n: number) =>
        page
          .locator(".task-overview summary")
          .filter({
            has: page.locator("span > small:first-of-type").filter({ hasText: `#${n} ·` }),
          })
          .locator(".readiness");
      await expect(row(41)).toHaveCount(0);
      await page.getByRole("link", { name: /Delivery conversation/ }).click();
      await page.getByText("Approve revision 1").click();
      await expect(
        page.locator(".plan-row").filter({ hasText: "Export menu" }).first(),
      ).toContainText("Eligible");
      await page
        .getByRole("link", { name: /Task overview/ })
        .first()
        .click();

      update(82, { state: "CLOSED" });
      await refresh.click();
      await expect(row(99)).toContainText("Paused");
      await expect(row(96)).toHaveText("Eligible");
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("combobox", { name: "Search commands" }).fill("Recover closed");
      await page.getByRole("option", { name: /Recover closed PR/ }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText(action, { exact: true }).click();
      await expect(dialog.getByRole("heading")).toBeFocused();
      if (action === "Reopen") {
        writeFileSync(join(home, "lost-response"), "");
        await dialog.getByText("Reopen PR", { exact: true }).click();
        await dialog.getByText("Check GitHub again", { exact: true }).click();
        await expect(row(82)).toHaveText("Eligible");
        expect(readFileSync(join(home, "reopens"), "utf8")).toBe("acme/api-82\n");
      } else {
        if (action === "Replace") {
          await dialog.getByRole("combobox").selectOption("acme/web-99");
          await dialog.getByText("Check dependencies").click();
          await expect(dialog.getByRole("alert")).toContainText("cycle");
          await dialog.getByRole("combobox").selectOption("acme/api-83");
        }
        await dialog.getByText("Check dependencies").click();
        await expect(dialog.getByText("Approve revision 2")).toBeVisible();
        await expect(dialog.getByRole("heading")).toBeFocused();
        await expect(row(99)).toContainText("Paused");
        await dialog.getByText("Approve revision 2").click();
        await expect(
          page.locator(".task-overview summary").filter({ hasText: "Stream CSV" }),
        ).toContainText(action === "Replace" ? "Replaced by acme/api #83" : "Abandoned");
        await expect(row(99)).not.toContainText("#82");
        if (action === "Replace") await expect(row(99)).toContainText("#83");
      }
      await expect(row(96)).toHaveText("Eligible");
      await expect(page.locator(".recovery-outcome")).toBeFocused();
      await expect(page.locator(".recovery-outcome")).toContainText("#82");
      await expect(row(99)).toContainText("#96");
      expect(existsSync(join(home, "pushes"))).toBe(false);
    } finally {
      child.kill();
    }
  });
