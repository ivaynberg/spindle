import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test("retry only the failed upload, remove a file and deliver to one thread", async ({ page }) => {
  const home = mkdtempSync("/tmp/spindle-4k-");
  const child = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: { ...process.env, SPINDLE_HOME: home, SPINDLE_PORT: "15483" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const url = String((await once(child.stdout, "data"))[0]).trim();
    await page.goto(url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("fixture");
    const editor = page.getByLabel("Message", { exact: true });
    await editor.fill("First thread");
    await editor.press("Enter");
    await expect(page.locator(".user")).toHaveText("First thread");
    const first = page.url().split("/").pop();
    await page.getByText("New thread", { exact: true }).first().click();
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("fixture");
    await editor.fill("Compare the two totals");
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    );
    await page.route("**/api/uploads/*?name=line-items.csv", (route) => route.abort(), {
      times: 1,
    });
    await page.locator("input[type=file]").setInputFiles([
      { name: "checkout.png", mimeType: "image/png", buffer: png },
      { name: "line-items.csv", mimeType: "text/csv", buffer: Buffer.from("total,12") },
      {
        name: "old-invoice-export-december-2026.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("old"),
      },
    ]);
    await expect(page.getByText(/Connection lost/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: /Remove old-invoice/ }).click();
    await page.getByRole("button", { name: "Retry line-items.csv", exact: true }).click();
    await expect(editor).toHaveValue("Compare the two totals");
    await expect(page.locator("form .attachment small", { hasText: "Ready" })).toHaveCount(2);
    await editor.press("Enter");
    await expect(page.locator(".user .attachment")).toHaveCount(2);
    await expect(page.locator(".user img")).toBeVisible();
    const thread = page.url().split("/").pop() as string;
    const dir = join(home, "w", thread.replaceAll("-", "").slice(0, 20), ".spindle");
    const names = readdirSync(dir).filter((n) => n.includes("."));
    expect(names).toHaveLength(2);
    expect(readFileSync(join(dir, names.find((n) => n.endsWith(".csv")) as string), "utf8")).toBe(
      "total,12",
    );
    const file = names.find((n) => n.endsWith(".png"))?.split(".")[0];
    const headers = {
      Authorization: await page.evaluate(() => `Bearer ${localStorage.spindleSession}`),
    };
    const origin = new URL(url).origin;
    expect((await page.request.get(`${origin}/api/attachments/${thread}/${file}`)).status()).toBe(
      403,
    );
    expect(
      (await page.request.get(`${origin}/api/attachments/${first}/${file}`, { headers })).status(),
    ).toBe(404);
    expect(
      await (
        await page.request.get(`${origin}/api/attachments/${thread}/${file}`, { headers })
      ).body(),
    ).toEqual(png);
    await page.reload();
    await expect(page.locator(".user img")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 690 });
    await page.route("**/api/uploads/*?name=invoice-7.pdf", (route) => route.abort(), { times: 1 });
    await page.locator("input[type=file]").setInputFiles(
      Array.from({ length: 8 }, (_, i) => ({
        name: `invoice-${i}.pdf`,
        mimeType: "application/pdf",
        buffer: Buffer.from("invoice"),
      })),
    );
    await page.getByRole("button", { name: "Show failed upload" }).click();
    const retry = page.getByRole("button", { name: "Retry invoice-7.pdf" });
    await expect(retry).toBeFocused();
    await expect(retry).toBeInViewport();
    await retry.click();
    await expect(page.locator("form .attachment small", { hasText: "Ready" })).toHaveCount(8);
  } finally {
    const exit = once(child, "exit");
    child.kill();
    await exit;
    rmSync(home, { recursive: true, force: true });
  }
});
