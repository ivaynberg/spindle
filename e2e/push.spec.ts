import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

test("review one shared branch, reject a stale push and check a lost reply", async ({ page }) => {
  test.setTimeout(60000);
  const child = spawn(process.execPath, ["--import", "tsx", "tools/demo-5a.mjs", "14629"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const [data] = await once(child.stdout, "data");
    const { home, id, url, task } = JSON.parse(String(data));
    await openSession(page, url);
    await page.goto(new URL(`/thread/${id}`, url).href);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("Push acme/web").click();
    await expect(page.getByRole("heading", { name: "Review push" })).toBeFocused();
    await expect(page.getByText("github.com/acme/web/refs/heads/orders/csv")).toBeVisible();
    await expect(page.getByText("acme/api")).toHaveCount(0);
    const pushes = join(home, "pushes");
    expect(existsSync(pushes)).toBe(false);
    const second = readFileSync(join(home, "advance-web"), "utf8");
    execFileSync("git", [
      "--git-dir",
      join(home, "repositories/acme/web.git"),
      "update-ref",
      `refs/namespaces/${task}/refs/heads/orders/csv`,
      second,
    ]);
    await button("Push to GitHub").click();
    await expect(page.getByRole("alert")).toContainText("changed");
    await expect(button("Check GitHub")).toBeFocused();
    expect(existsSync(pushes)).toBe(false);
    await button("Check GitHub").click();
    await expect(page.getByText(second, { exact: true })).toBeVisible();
    writeFileSync(join(home, "lose"), "");
    await button("Push to GitHub").click();
    await expect(page.getByRole("status")).toContainText("unknown");
    const latest = readFileSync(join(home, "latest-web"), "utf8");
    execFileSync("git", [
      "--git-dir",
      join(home, "repositories/acme/web.git"),
      "update-ref",
      `refs/namespaces/${task}/refs/heads/orders/csv`,
      latest,
    ]);
    await button("Check GitHub").click();
    await expect(page.getByRole("status")).toContainText("without replay");
    await expect(page.getByRole("status")).toContainText(second);
    await expect(page.getByRole("status")).toContainText("has not been pushed");
    await expect(page.getByText(latest, { exact: true })).toBeVisible();
    expect(readFileSync(pushes, "utf8")).toBe("push\n");
    await button("Close review").click();
    await expect(button("Push acme/web")).toBeFocused();
    await button("Push acme/api").click();
    await expect(button("Push to GitHub")).toBeVisible();
    const disconnected = join(home, "offline");
    writeFileSync(disconnected, "");
    await button("Refresh").click();
    await expect(button("Reconnect")).toBeVisible();
    await page.locator(".patch .add:enabled").first().click();
    await page.getByLabel("Line comment").fill("Cover empty results.");
    await expect(button("Send review (1)")).toBeDisabled();
    await expect(page.getByRole("alert")).toContainText("Stale");
    rmSync(disconnected);
    await button("Reconnect").click();
    await button("Send review (1)").click();
    await expect(page.locator("article")).toContainText("Cover empty results.");
    await button("Thread actions…").click();
    await button("Settle thread…").click();
    await button("Settle thread").click();
    await expect(page.getByText("Restore points", { exact: true })).toBeVisible();
    expect(readFileSync(pushes, "utf8")).toBe("push\n");
  } finally {
    const exit = once(child, "exit");
    child.kill();
    await exit;
  }
});
