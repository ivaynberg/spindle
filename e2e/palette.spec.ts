import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";

import { expect, test } from "@playwright/test";

test("palette navigates, retries, restores focus and honors a saved binding", async ({ page }) => {
  const home = mkdtempSync("/tmp/sp7d-");
  const { a, b } = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "e2e/history-seed.mts", home], {
      encoding: "utf8",
    }),
  );
  const child = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: { ...process.env, SPINDLE_HOME: home, SPINDLE_PORT: process.env.PALETTE_PORT ?? "15774" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const url = new URL(String((await once(child.stdout, "data"))[0]).trim());

    await page.goto(url.href);
    const press = (key: string) => page.keyboard.press(key);
    const field = page.getByRole("combobox", { name: "Search commands" });
    const draft = page.getByPlaceholder(/Message Spindle/);
    await draft.fill("Keep me");
    await press("ArrowLeft");
    await press("ControlOrMeta+k");
    await expect(field).toBeFocused();
    await press("Escape");
    await expect(draft).toBeFocused();
    await press("x");
    await expect(draft).toHaveValue("Keep mxe");
    await press("ControlOrMeta+k");
    await press("Tab");
    await field.fill("Checkout reliability");
    await expect(page.locator("#choices [aria-selected=true] .task-badge")).toHaveAttribute(
      "data-label",
      "CR",
    );
    await expect(page.locator("#choices [aria-selected=true]")).toContainText(
      "Checkout reliability",
    );
    await press("Enter");
    await expect(page).toHaveURL(new RegExp(`${a}$`));
    await expect(page.locator("#thread-title")).toBeFocused();
    await press("ControlOrMeta+k");
    await press("Tab");
    await press("Tab");
    await page.route("**/api/historySearch*", (r) => r.abort(), { times: 1 });
    await field.fill("retry budget");
    await expect(page.getByText("Retry message search")).toBeVisible();
    await press("Enter");
    const hits = page.locator("#choices button");
    await expect(hits).toHaveCount(2);
    await expect(hits.locator(".task-badge")).toHaveCount(2);
    await press("ArrowDown");
    await expect(hits.last()).toHaveAttribute("aria-selected", "true");
    if (!(await hits.last().innerText()).includes("Billing migration")) await press("ArrowUp");
    await press("Enter");
    await expect(page).toHaveURL(new RegExp(`${b}$`));
    await expect(page.locator(".history-match")).toBeFocused();
    await expect(page.locator(".history-match")).toContainText("three attempts");
    await press("Escape");
    await expect(field).toHaveValue("retry budget");
    await expect(page.locator("#choices [aria-selected=true]")).toContainText("Billing migration");
    await press("Escape");
    await press("ControlOrMeta+k");
    await press("Shift+Tab");
    await field.fill("shortcuts");
    await press("Enter");
    const record = page.getByRole("button", { name: /Command palette shortcut/ });
    await record.press("ControlOrMeta+Shift+j");
    await record.press("Alt+ArrowDown");
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await expect(page.getByText(/Reserved for/)).toBeVisible();
    await record.press("ControlOrMeta+Shift+k");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(record).toBeHidden();
    await page.reload();
    await expect(page.getByText("Commands", { exact: false }).first()).toBeVisible();
    await press("ControlOrMeta+k");
    await expect(field).toBeHidden();
    await press("ControlOrMeta+Shift+k");
    await expect(field).toBeFocused();
  } finally {
    child.kill();
    await once(child, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
