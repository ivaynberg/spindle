import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("experimental flags focus, retry, synchronize and reset independently of other settings", async ({
  page,
  context,
}) => {
  const home = mkdtempSync("/tmp/spindle-flags-");
  const server = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: {
      PATH: process.env.PATH,
      HOME: home,
      SPINDLE_HOME: home,
      SPINDLE_PORT: process.env.FLAGS_PORT ?? "17397",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await page.goto(String((await once(server.stdout, "data"))[0]).trim());
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const inbox = page.getByLabel("Decision Inbox", { exact: true });
    const conflicts = page.getByLabel("Conflict Prediction", { exact: true });
    const save = button("Save changes");
    const open = async (name: string) => {
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("combobox", { name: "Search commands" }).fill(name);
      await page.getByRole("option", { name: new RegExp(name) }).click();
      await expect(page.getByLabel(name, { exact: true })).toBeFocused();
    };
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "125%";
    });
    await open("Decision Inbox");
    await expect(button("Experimental")).toBeInViewport({ ratio: 1 });
    await expect(inbox).toHaveValue("off");
    await expect(conflicts).toHaveValue("off");
    await expect(save).toBeDisabled();
    await inbox.selectOption("on");
    await inbox.selectOption("off");
    await expect(save).toBeDisabled();
    await inbox.selectOption("on");
    await button("General").click();
    await button("Experimental").click();
    await expect(inbox).toHaveValue("on");
    await page.route("**/api/updateExperimental", (r) => r.abort(), { times: 1 });
    await save.click();
    await expect(page.getByText(/Couldn’t save experimental settings/)).toBeVisible();
    await expect(inbox).toHaveValue("on");
    await save.click();
    await expect(save).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await open("Conflict Prediction");
    await expect(inbox).toHaveValue("on");
    await expect(conflicts).toHaveValue("off");
    await conflicts.selectOption("on");
    const other = await context.newPage();
    await other.goto(page.url());
    await other.getByRole("button", { name: "Settings", exact: true }).click();
    await other.getByRole("button", { name: "Experimental", exact: true }).click();
    await other.getByLabel("Decision Inbox", { exact: true }).selectOption("off");
    await other.getByRole("button", { name: "Save changes" }).click();
    await expect(save).toBeDisabled();
    await button("Reload experimental settings").click();
    await expect(inbox).toHaveValue("off");
    await expect(conflicts).toHaveValue("off");
    await conflicts.selectOption("on");
    await save.click();
    await expect(save).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 780 });
    await button("Settings").click();
    await page.getByLabel("Settings section").selectOption("Experimental");
    await expect(conflicts).toHaveValue("on");
    await button("Reset section").click();
    await expect(conflicts).toHaveValue("off");
    await button("Cancel").click();
    await button("Settings").click();
    await page.getByLabel("Settings section").selectOption("Experimental");
    await expect(conflicts).toHaveValue("on");
    await button("Reset section").click();
    await save.click();
    await expect(save).toHaveCount(0);
  } finally {
    server.kill();
    await once(server, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
