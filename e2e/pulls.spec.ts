import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

test("task pull requests survive a lost creation reply and keep follow-up identity", async ({
  page,
}) => {
  test.setTimeout(60000);
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "tools/demo-5a.mjs", "14639", "--pulls"],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  try {
    const [data] = await once(child.stdout, "data");
    const { url, id, home, task } = JSON.parse(String(data));
    await openSession(page, url);
    await page.goto(new URL(`/thread/${id}`, url).href);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const pulls = page.locator(".pulls");
    await expect(pulls).toContainText("acme/web#184");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Show task pull requests");
    await page.keyboard.press("Enter");
    await expect(page.locator("#pull-heading")).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
    ).toBe(0);
    await button("Link existing…").click();
    await pulls.getByLabel("Repository").selectOption("acme/web");
    await pulls.getByLabel("PR number").fill("187");
    await button("Look up").click();
    await expect(button("Link to task")).toBeFocused();
    await button("Link to task").click();
    await expect(pulls).toContainText("Closed");
    const git = (...args: string[]) =>
      execFileSync("git", ["--git-dir", join(home, "repositories/acme/api.git"), ...args], {
        encoding: "utf8",
      }).trim();
    const ref = `refs/namespaces/${task}/refs/heads/orders/csv`;
    const original = git("rev-parse", ref);
    git("update-ref", ref, git("rev-parse", "refs/heads/main"));
    await button("Create PR for acme/api").click();
    await expect(page.getByText(/No changes against main/)).toBeVisible();
    await expect(button("PR details…")).toHaveCount(0);
    expect(existsSync(join(home, "pushes"))).toBe(false);
    expect(existsSync(join(home, "creates"))).toBe(false);
    await button("Close review").click();
    await expect(page.locator("#pull-heading")).toBeFocused();
    git("update-ref", ref, original);
    await button("Create PR for acme/api").click();
    await button("PR details…").click();
    await expect(page.getByRole("dialog")).toContainText("Verification");
    await button("Edit").click();
    await page.getByLabel("Description", { exact: true }).fill("## Export\nMatching orders");
    await button("Preview").click();
    await button("Push and create PR").click();
    await expect(page.getByRole("dialog")).toContainText("unknown", { timeout: 15000 });
    await page.keyboard.press("Escape");
    await button("Close review").click();
    await expect(page.locator("#pull-heading")).toBeFocused();
    const replaced = join(home, "replaced-api");
    writeFileSync(replaced, "");
    await page.reload();
    await button("Reconnect").click();
    await expect(pulls).toContainText("Could not verify acme/api");
    await expect(pulls.locator("details")).toHaveCount(2);
    rmSync(replaced);
    await button("Reconnect").click();
    await expect(pulls).toContainText("Queued");
    await pulls.locator("summary").filter({ hasText: "acme/web#184" }).click();
    writeFileSync(join(home, "advance-on-create"), "");
    await button("Create follow-up…").click();
    await button("PR details…").click();
    await button("Push and create PR").click();
    await expect(pulls).toContainText("Follow-up to acme/web#184", { timeout: 15000 });
    await expect(page.locator("#pull-heading")).toBeFocused();
    await expect(pulls).toContainText("cccccccc");
    await button("Refresh").click();
    await expect(button("Refresh")).toBeEnabled();
    const offline = join(home, "offline");
    writeFileSync(offline, "");
    await button("Create PR for acme/web").click();
    await expect(page.locator(".push-review")).toContainText("GitHub head");
    await expect(button("PR details…")).toHaveCount(0);
    rmSync(offline);
    await button("Reconnect").click();
    await expect(page.locator(".push-review")).toContainText("Merge base with main");
    await expect(button("PR details…")).toBeEnabled();
    await button("Close review").click();
    await page.locator("aside a").filter({ hasText: "Check CSV compatibility" }).click();
    await expect(pulls.locator("details")).toHaveCount(4);
    await expect(pulls).toContainText("Queued");
    await expect(pulls).toContainText("Open");
    await page.locator("section textarea").first().fill("@#184");
    await expect(page.locator("#references button")).toHaveCount(2);
    await page.locator("#references button").filter({ hasText: "acme/api#184" }).click();
    await expect(page.locator(".ref-tray")).toContainText("acme/api#184");
    expect(readFileSync(join(home, "creates"), "utf8")).toBe("acme/api\nacme/web\n");
  } finally {
    const exit = once(child, "exit");
    child.kill();
    await exit;
  }
});
