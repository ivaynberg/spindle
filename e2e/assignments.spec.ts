import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test("review assignments, follow lineage and approve a scoped read in a separate task", async ({
  page,
}) => {
  const home = mkdtempSync("/tmp/sp4f-");
  const proc = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: { ...process.env, SPINDLE_HOME: home, SPINDLE_PORT: "15736" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const cli = (id: string, args: string[], input = "") =>
    execFileSync(join(home, "w", id.replaceAll("-", "").slice(0, 20), ".spindle/spindle"), args, {
      input,
      encoding: "utf8",
    });
  try {
    const url = String((await once(proc.stdout, "data"))[0]).trim();
    await page.goto(url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("fixture");
    const editor = page.getByLabel("Message", { exact: true });
    await editor.fill("Plan billing work");
    await editor.press("Enter");
    await expect(page.locator(".user")).toHaveText("Plan billing work");
    const planner = page.url().split("/").pop() as string;
    cli(planner, ["docs", "write", "Plan", "--create"], "Split billing work");
    cli(planner, ["docs", "write", "Export requirements", "--create"], "Use UTC dates.");
    const source = JSON.parse(cli(planner, ["task", "show"])).task;
    const propose = (key: string) =>
      cli(planner, [
        "assignment",
        "propose",
        JSON.stringify({
          key,
          plan: "Plan",
          version: 1,
          jobs: [
            { title: "Export invoices", brief: "Generate CSV", newTask: "Exports" },
            { title: "Filter invoices", brief: "Filter invoice list" },
          ],
        }),
      ]);
    propose("denied");
    await page.getByRole("button", { name: "Deny", exact: true }).click();
    await expect(page.getByText("Denied", { exact: true })).toBeVisible();
    propose("approved");
    await page.locator("aside").getByText("Document access", { exact: true }).click();
    await page
      .locator("aside")
      .getByLabel(/Export requirements/)
      .selectOption("Private");
    await expect(page.locator("aside").getByLabel(/Export requirements/)).toHaveValue("Private");
    const trigger = page.getByRole("button", { name: /Destination for Export invoices/ });
    await trigger.press("Enter");
    await expect(page.getByPlaceholder("Search tasks")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await page.getByRole("button", { name: "Review access" }).press("Enter");
    await expect(page.getByRole("heading", { name: "Confirm assignments" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("combobox", { name: /Exports · Export requirements/ }),
    ).toBeFocused();
    await expect(page.getByText("Private by default")).toBeVisible();
    await page.getByRole("button", { name: "Allow once" }).click();
    await page.locator("article").getByText("Export invoices ↗").click();
    await expect(page.locator("article").getByText(/Assigned by/)).toBeVisible();
    await expect(page.locator(".assignment-notice")).toContainText("Generate CSV");
    await expect(page.locator(".assignment-notice")).not.toContainText(source);
    const worker = page.url().split("/").pop() as string;
    cli(worker, ["assignment", "request", source, "Export requirements", "Need CSV fields"]);
    await page.getByRole("button", { name: "Share v1 once" }).click();
    await expect(page.getByText("Snapshot shared")).toBeVisible();
    expect(
      JSON.parse(cli(worker, ["assignment", "read", source, "Export requirements"])).body,
    ).toBe("Use UTC dates.");
    cli(worker, ["assignment", "complete", "CSV ready"]);
    await page.locator("article").getByText("Plan billing work ↗").click();
    await page.getByRole("button", { name: "Accept result" }).click();
    await expect(page.getByText("1 of 2 accepted")).toBeVisible();
  } finally {
    proc.kill();
    rmSync(home, { recursive: true, force: true });
  }
});
