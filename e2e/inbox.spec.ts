import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("inbox retries answers, keeps history and falls back to the source thread", async ({
  page,
}) => {
  const home = mkdtempSync("/tmp/sp-inbox-");
  execFileSync(process.execPath, ["--import", "tsx", "e2e/inbox-seed.mts", home]);
  const server = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: {
      PATH: process.env.PATH,
      HOME: home,
      SPINDLE_HOME: home,
      SPINDLE_PORT: process.env.INBOX_PORT ?? "17422",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await page.goto(String((await once(server.stdout, "data"))[0]).trim());
    const button = (name: RegExp) => page.getByRole("button", { name });
    await expect(button(/^Decision Inbox/)).toContainText("2");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Open Decision Inbox");
    await page.getByRole("option", { name: /Open Decision Inbox/ }).click();
    await expect(button(/Send answer/).first()).toBeDisabled();
    await expect(page.locator(".decision-list h3").first()).toHaveCSS("text-transform", "none");
    await button(/All matching orders/).click();
    await page.route("**/api/answerDecision", (r) => r.abort(), { times: 1 });
    await button(/Send answer/)
      .first()
      .click();
    await expect(page.getByRole("alert").filter({ hasText: "Couldn’t confirm" })).toBeVisible();
    const second = await page.context().newPage();
    await second.goto(page.url());
    await second.getByRole("button", { name: /^Decision Inbox/ }).click();
    await second.getByRole("button", { name: "Current page" }).click();
    const submitted = page.waitForRequest((r) => r.url().endsWith("/api/answerDecision"));
    await button(/^Retry$/).click();
    const request = await submitted;
    await expect(page.getByText(/Answer saved in/)).toBeFocused();
    const replay = await page.request.fetch(request);
    expect(replay.ok()).toBe(true);
    const conflict = await page.request.fetch(request, {
      data: { ...request.postDataJSON(), answer: "Current page" },
    });
    expect(conflict.ok()).toBe(false);
    await expect(second.getByRole("button", { name: "Current page" })).toHaveCount(0);
    await second.close();
    await expect(button(/^Decision Inbox/)).toContainText("1");
    await button(/^Answered/).click();
    await expect(page.locator(".decision-list")).toContainText("All matching orders");
    await button(/^Pending/).click();
    await button(/Custom reply/).click();
    await page.getByLabel(/Answer to How/).fill("Use UTC and include seconds.");
    await button(/View thread/).click();
    await expect(page.getByLabel(/Answer to How/)).toHaveValue("Use UTC and include seconds.");
    await button(/^Settings$/).click();
    await button(/^Experimental$/).click();
    await page.getByLabel("Decision Inbox", { exact: true }).selectOption("off");
    await button(/Save changes/).click();
    await expect(button(/^Decision Inbox/)).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 780 });
    await button(/Send answer/).click();
    await expect(page.locator(".decision")).toContainText("Use UTC and include seconds.");
    await page.reload();
    await expect(page.locator(".decision")).toContainText("Use UTC and include seconds.");
    await expect(button(/^Decision Inbox/)).toHaveCount(0);
  } finally {
    server.kill();
    await once(server, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
