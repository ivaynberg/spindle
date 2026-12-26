import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

test("Unpushed pins a draft across first push and recovers from cached GitHub tracking", async ({
  page,
}) => {
  test.setTimeout(90000);
  const child = spawn(process.execPath, ["--import", "tsx", "tools/demo-5a.mjs", "14783"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const { url, id, home } = JSON.parse(String((await once(child.stdout, "data"))[0]));
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const git = (cwd: string, ...args: string[]) =>
      execFileSync("git", args, {
        cwd,
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          GIT_ALLOW_PROTOCOL: "file",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
        },
      }).trim();
    const checkout = (project: string) =>
      join(home, "w", id.replaceAll("-", "").slice(0, 20), `acme--${project}`);
    const web = checkout("web");
    const first = git(web, "rev-parse", "HEAD");
    const base = git(web, "rev-parse", "HEAD^");
    await openSession(page, url);
    await page.goto(new URL(`/thread/${id}`, url).href);
    await button("Review changes").click();
    const status = page.locator(".baselines .push-review").filter({ hasText: "acme/web" });
    await expect(status).toContainText("Merge base with main", { timeout: 15000 });
    await status.getByLabel("Commit details for acme/web").click();
    await expect(status).toContainText(base);
    await expect(status).toContainText(first);
    await button("web.ts").click();
    await page.locator(".patch .add").first().click();
    await page.getByLabel("Line comment").fill("Check escaping");
    await button("Save draft").click();
    await button("Side by side").click();
    for (const project of ["web", "api"]) {
      git(checkout(project), "push", join(home, `${project}.git`), "HEAD:refs/heads/orders/csv");
    }
    await button("Send review (1)").click();
    await expect(page.getByRole("alert")).toContainText("Review changed", { timeout: 15000 });
    await expect(page.locator(".comments")).toContainText("Check escaping");
    await expect(status).toContainText(base);
    await button("Remove").click();
    await button("Refresh").click();
    await expect(page.getByText("No changes in this comparison.")).toBeVisible({ timeout: 15000 });
    await expect(status).toContainText(`GitHub head ${first.slice(0, 10)}`);
    const second = readFileSync(join(home, "advance-web"), "utf8");
    git(web, "reset", "--hard", second);
    await button("Refresh").click();
    await expect(status).toContainText(second, { timeout: 15000 });
    await expect(page.locator(".patch")).toContainText("header: true");
    await expect(button("web.test.ts")).toHaveCount(0);
    writeFileSync(join(home, "offline"), "");
    await button("Refresh").click();
    await expect(status).toContainText("Stale GitHub data");
    await expect(status).toContainText(first);
    await page.locator(".patch .add").first().click();
    await page.getByLabel("Line comment").fill("Keep headers");
    await button("Save draft").click();
    await expect(button("Send review (1)")).toBeDisabled();
    await button("Reconnect").click();
    await expect(page.getByText(/Still offline/)).toBeVisible();
    rmSync(join(home, "offline"));
    await button("Reconnect").click();
    await expect(button("Send review (1)")).toBeEnabled({ timeout: 15000 });
    await expect(status).not.toContainText("Stale");
  } finally {
    child.kill();
  }
});
