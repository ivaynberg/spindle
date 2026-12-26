import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("preview, failed save and retry expire a short result in an open conversation", async ({
  page,
}) => {
  const home = mkdtempSync("/tmp/sp7f-");
  execFileSync(process.execPath, ["--import", "tsx", "e2e/retention-seed.mts", home]);
  const child = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: {
      ...process.env,
      SPINDLE_HOME: home,
      SPINDLE_PORT: process.env.RETENTION_PORT ?? "15776",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await page.goto(String((await once(child.stdout, "data"))[0]).trim());
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.getByRole("link", { name: "Verify checkout before release" }).click();
    const worked = page.getByRole("button", { name: /Worked for/ });
    await worked.click();
    await page.getByText("Ran yarn build").click();
    await expect(page.getByText("PRIVATE_SAMPLE_17")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("PRIVATE_SAMPLE_17");
    await expect(page.getByText(/No matches. Try/)).toBeVisible();
    await page.keyboard.press("Escape");
    await button("Settings").click();
    await button("History").click();
    const field = page.getByLabel("Keep tool results for");
    await expect(field).toHaveValue("7");
    await field.fill("0");
    await expect(page.getByRole("alert")).toContainText("whole number");
    await field.fill("3");
    await button("Preview changes").press("Enter");
    await expect(page.locator(".settings-note[role=status]")).toBeFocused();
    await expect(page.getByText("1 result will expire now")).toBeVisible();
    await page.route("**/api/updateRetention*", (r) => r.abort(), { times: 1 });
    await button("Save changes").click();
    await expect(page.getByRole("alert")).toContainText("history settings");
    await button("Preview changes").press("Enter");
    await expect(page.locator(".settings-note[role=status]")).toBeFocused();
    await button("Save changes").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("PRIVATE_SAMPLE_17")).toHaveCount(0);
    await expect(worked).toBeVisible();
    if ((await worked.getAttribute("aria-expanded")) === "false") await worked.click();
    if (!(await page.getByText("Output expired").isVisible()))
      await page.getByText("Ran yarn build").click();
    await expect(page.getByText("Output expired")).toBeVisible();
    await expect(page.getByText("The checkout build passed.")).toBeVisible();
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "layout") throw Error("Storage full");
        write.call(this, key, value);
      };
    });
    await button("Settings").click();
    await button("Review").click();
    await page.getByLabel("Diff layout").selectOption("split");
    await button("History").click();
    await field.fill("2");
    await button("Preview changes").click();
    await button("Save changes").click();
    await expect(page.getByRole("alert")).toContainText(/History saved.*browser storage/);
    await expect(field).toHaveValue("2");
    await button("Cancel").click();
    await expect(page.getByText("Output expired")).toBeVisible();
  } finally {
    child.kill();
    await once(child, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
