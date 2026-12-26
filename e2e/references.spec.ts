import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("pick scoped references and recover from a removed checkout file", async ({ page }) => {
  const home = mkdtempSync("/tmp/sp4l-");
  const { id, file } = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "e2e/reference-seed.mts", home], {
      encoding: "utf8",
    }),
  );
  const child = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: { ...process.env, SPINDLE_HOME: home, SPINDLE_PORT: process.env.REF_PORT ?? "15484" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const url = new URL(String((await once(child.stdout, "data"))[0]).trim());
    url.pathname = `/thread/${id}`;
    await page.goto(url.href);
    const editor = page.getByRole("textbox", { name: "Message", exact: true });
    await page.route("**/api/references*", (route) => route.abort(), { times: 1 });
    await editor.fill("Compare @retry");
    await expect(page.getByText(/Enter to retry/)).toBeVisible();
    await editor.press("Enter");
    await expect(editor).toBeFocused();
    await expect(page.locator("#references button")).toHaveCount(2);
    await editor.press("ArrowDown");
    await editor.press("Enter");
    for (const term of ["retry", "plan", "audit"]) {
      await editor.fill(`Compare @${term}`);
      await expect(page.locator("#references button")).toHaveCount(1);
      await editor.press("Enter");
    }
    await expect(page.locator(".ref-tray button")).toHaveCount(4);
    await page.reload();
    await expect(page.locator(".ref-tray button")).toHaveCount(4);
    rmSync(file);
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
    await editor.press("Enter");
    await expect(page.getByText(/retry.ts is unavailable/)).toBeVisible();
    await expect(page.locator(".ref-tray [aria-invalid=true]")).toContainText("Missing");
    await expect(editor).toHaveValue("Compare ");
    await page.getByRole("button", { name: /Remove acme\/storefront/ }).click();
    await editor.press("Enter");
    await expect(page.locator(".user .ref-label")).toHaveCount(3);
    await expect(page.locator(".user").last()).toContainText("Audit retries");
  } finally {
    child.kill();
    await once(child, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
