import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";

test("history search after restart opens the exact settled message without starting work", async ({
  page,
}) => {
  const home = mkdtempSync("/tmp/sp7c-");
  const { a, b } = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "e2e/history-seed.mts", home], {
      encoding: "utf8",
    }),
  );
  const child = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: { ...process.env, SPINDLE_HOME: home, SPINDLE_PORT: process.env.HISTORY_PORT ?? "15773" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const url = new URL(String((await once(child.stdout, "data"))[0]).trim());
    const res = await page.request.get(
      `${url.origin}/api/historySearch?input=${encodeURIComponent(JSON.stringify({ query: "retry budget", offset: 0 }))}`,
    );
    expect(res.status()).toBe(403);
    await page.goto(url.href);
    const search = page.getByRole("button", { name: "Search history" });
    await search.click();
    const field = page.getByRole("searchbox");
    await page.context().setOffline(true);
    await field.fill("no such phrase");
    await expect(page.getByText(/Offline. Search/)).toBeVisible();
    await page.context().setOffline(false);
    await expect(page.getByText(/No matching messages/)).toBeVisible();
    await page.route("**/api/historySearch*", (r) => r.abort(), { times: 1 });
    await field.fill("retry budget");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.locator(".history-hit")).toHaveCount(2);
    const settled = page.locator(".history-hit").filter({ hasText: "Billing migration" });
    await settled.click();
    await expect(page).toHaveURL(new RegExp(`${b}$`));
    await expect(page.locator(".history-match")).toBeFocused();
    await expect(page.locator(".history-match")).toContainText("three attempts");
    expect(await page.evaluate(() => CSS.highlights.has("history"))).toBe(true);
    await expect(page.getByText(/Settled · Reopen/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(settled).toBeFocused();
    await settled.press("Enter");
    await page.getByText("Back to results").click();
    await expect(settled).toBeFocused();
    await page.locator(".history-hit").filter({ hasText: "Checkout reliability" }).click();
    await expect(page).toHaveURL(new RegExp(`${a}$`));
    await expect(page.locator(".history-match")).toContainText("ten seconds");
    await page.getByRole("button", { name: "Scroll to bottom" }).click();
    const article = page.getByRole("article", { name: "Conversation" });
    expect(
      await article.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
    ).toBeLessThanOrEqual(1);
    await page.getByLabel("Dismiss highlight").click();
    await expect(page.locator(".history-match")).toHaveCount(0);
    await search.click();
    await expect(field).toHaveValue("retry budget");
    await field.press("Escape");
    await expect(search).toBeFocused();
    const db = new DatabaseSync(`${home}/spindle.sqlite`, { readOnly: true });
    try {
      expect(
        db
          .prepare(
            "SELECT working,settled FROM sessions JOIN threads ON sessions.thread=threads.id WHERE threads.id=?",
          )
          .get(b),
      ).toMatchObject({ working: 0, settled: 1 });
      expect(db.prepare("SELECT count(*) n FROM events WHERE thread=?").get(b)?.n).toBe(6);
    } finally {
      db.close();
    }
  } finally {
    child.kill();
    await once(child, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
