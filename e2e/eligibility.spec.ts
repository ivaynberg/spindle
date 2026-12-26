import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

test("current evidence gates only affected branches and never publishes", async ({ page }) => {
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "tools/demo-5a.mjs", "14762", "--plan", "--eligibility"],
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
    update(82, { results: ["FAILURE"] });
    await refresh.click();
    await expect(row(82)).toContainText("Contract tests · failed");
    update(82, { results: ["SUCCESS"], headRefOid: "b".repeat(40), reviewHead: "a".repeat(40) });
    update(99, { results: ["FAILURE"] });
    await refresh.click();
    await expect(row(82)).toContainText("Approval required");
    await row(82).click();
    await expect(page.locator(".task-overview details[open]")).toContainText(
      "GitHub merge status · clean",
    );
    await expect(page.locator(".task-summary [role=status]")).toContainText("blocked");
    await row(82).click();
    await expect(row(96)).toHaveText("Eligible");
    await expect(row(99)).toContainText("explicitly request a push");
    await expect(
      page.locator(".task-overview a").filter({ hasText: "Downstream edits" }),
    ).toHaveCount(1);
    update(82, { reviewHead: "b".repeat(40) });
    update(99, { results: ["SUCCESS"] });
    await refresh.click();
    await expect(row(82)).toHaveText("Eligible");
    await expect(row(99)).toContainText("explicitly request a push");
    update(82, { state: "MERGED" });
    update(96, { state: "MERGED" });
    update(99, { headRefOid: "c".repeat(40) });
    await refresh.click();
    await expect(row(99)).toContainText("Publish @acme/export");
    await expect(row(99)).not.toContainText("request a push");
    update(99, { results: ["SUCCESS", "SUCCESS"] });
    await refresh.click();
    await expect(row(99)).toHaveText("Blocked · Deploy production API · pending");
    update(99, { results: ["SUCCESS", "SUCCESS", "SUCCESS"] });
    await refresh.click();
    await expect(row(99)).toHaveText("Eligible");
    update(99, { baseRefName: "release" });
    await refresh.click();
    await expect(row(99)).toContainText("Expected main");
    update(99, { baseRefName: "main" });
    await refresh.click();
    await expect(row(99)).toHaveText("Eligible");
    writeFileSync(join(home, "offline"), "");
    await refresh.click();
    await expect(row(99)).toContainText("Refresh to verify");
    unlinkSync(join(home, "offline"));
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(row(99)).toHaveText("Eligible");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Order history");
    await page.getByRole("option", { name: /Task · Waiting for delivery/ }).click();
    await expect(row(99)).toHaveText("Eligible");
    update(99, { state: "MERGED", results: ["SUCCESS", "SUCCESS", "PENDING"] });
    await refresh.click();
    const summary = page.locator(".task-summary");
    await expect(page.locator("nav .delivery a")).toHaveText(/1 gated PR/);
    await expect(page.locator(".delivery-note")).toContainText("Deploy production API · pending");
    await expect(summary).not.toContainText("Complete");
    await page.reload();
    await expect(page.locator("nav .delivery a")).toHaveCount(1);
    writeFileSync(join(home, "offline"), "");
    await refresh.click();
    await expect(page.locator(".task-overview [role=alert]").first()).toBeVisible();
    await expect(summary).not.toContainText("Complete");
    unlinkSync(join(home, "offline"));
    update(99, { results: ["SUCCESS", "SUCCESS", "SUCCESS"] });
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(summary).toContainText("Complete");
    await expect(page.locator("nav .delivery a")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Order history");
    await page
      .getByRole("option", { name: /Task overview/ })
      .first()
      .click();
    await expect(summary).toContainText("Complete");
    expect(existsSync(join(home, "pushes"))).toBe(false);
  } finally {
    child.kill();
  }
});
