import { spawn } from "node:child_process";
import { once } from "node:events";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

test("waiting for delivery opens the overview and starts a standard sibling only on send", async ({
  page,
}) => {
  test.setTimeout(60000);
  const child = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      "tools/demo-5a.mjs",
      process.env.DELIVERY_PORT ?? "14659",
      "--pulls",
      "--delivery",
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  try {
    const { url, id, task, home } = JSON.parse(String((await once(child.stdout, "data"))[0]));
    await openSession(page, url);
    await page.goto(new URL(`/thread/${id}`, url).href);
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click({ timeout: 6000 });
    const delivery = page.locator("nav .delivery a");
    const settle = async () => {
      await click("Thread actions…");
      await click("Settle thread…");
      await click("Settle thread");
      await expect(page.locator(".life dialog")).toBeHidden({ timeout: 15000 });
      // Navigation follows the refresh of the settled thread and its delivery status.
      await expect(page).toHaveURL(new RegExp(`/task/${task}$`), { timeout: 15000 });
    };
    await expect(page.locator("#thread-title")).toHaveText("Export orders as CSV");
    await expect(delivery).toHaveCount(0);
    await page.setViewportSize({ width: 780, height: 800 });
    await click("Inspector");
    await settle();
    await expect(page.locator(".task-overview")).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    const overview = page.locator(".task-overview");
    for (const mode of ["task", "thread"]) {
      await expect(delivery).toHaveCount(1);
      await expect(delivery).toContainText("1 open · 1 queued");
      await expect(page.locator("nav .group:not(.delivery)")).not.toContainText("Order exports");
      await expect(page.locator("nav")).toContainText("Update setup notes");
      await click(`Group by ${mode} ⇄`);
    }
    await page.reload();
    await expect(overview.locator("details")).toHaveCount(3);
    await expect(overview.locator('a[href^="/thread/"]')).toHaveCount(2);
    await expect(overview).toContainText("Merge queued");
    writeFileSync(join(home, "offline"), "");
    await click("Refresh");
    await expect(overview.getByRole("alert")).toContainText("Showing saved history");
    await expect(overview.getByRole("button", { name: "Retry" })).toBeFocused();
    rmSync(join(home, "offline"));
    await click("Retry");
    await expect(overview.getByRole("button", { name: "Refresh" })).toBeEnabled();
    await overview.getByRole("link", { name: /Export orders/ }).click();
    await expect(delivery).toHaveCount(1);
    await click("Reopen thread");
    await expect(delivery).toHaveCount(0);
    await settle();
    await click("New thread");
    const taskInput = page.locator("#draft-task");
    await expect(taskInput).toHaveValue("Order exports");
    await expect(page.locator("#task-intent")).toContainText("Add to task");
    await click("Cancel draft");
    await expect(taskInput).toHaveValue("");
    await expect(delivery).toHaveCount(1);
    const command = async (text: string) => {
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("combobox", { name: "Search commands" }).fill(text);
      await page.keyboard.press("Enter");
    };
    await command("Order exports");
    await expect(overview).toBeVisible();
    await expect(page.locator("#thread-title")).toBeFocused();
    await command("Add thread to this task");
    await expect(taskInput).toHaveValue("Order exports");
    await page.getByLabel("Message", { exact: true }).fill("Review column names");
    await click("Send");
    await expect(page).toHaveURL(/\/thread\//);
    await expect(delivery).toHaveCount(0);
    await expect(page.locator("nav")).toContainText("Review column names");
  } finally {
    child.kill();
    await once(child, "exit");
  }
});
