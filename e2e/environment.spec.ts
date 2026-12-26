import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { installProviders } from "./providers";

test("environment rules require confirmation, keep failed edits and reset on mobile", async ({
  page,
}) => {
  const home = mkdtempSync("/tmp/spindle-env-");
  const server = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: {
      PATH: process.env.PATH,
      HOME: home,
      SPINDLE_HOME: home,
      SPINDLE_PORT: "17392",
      AWS_REGION: "sensitive-test-value",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const [url] = await once(server.stdout, "data");
    await page.goto(String(url).trim());
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const rules = page.getByLabel("Environment variables", { exact: true });
    const save = button("Save changes");
    const open = async () => {
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("combobox", { name: "Search commands" }).fill("environment");
      await page.getByRole("option", { name: /Agent environment variables/ }).click();
      await expect(rules).toBeFocused();
    };
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await open();
    await expect(rules).toHaveValue("");
    await rules.fill("AWS-*, SECRET=bad");
    await expect(save).toBeDisabled();
    await rules.fill("AWS_*, *_TOKEN");
    await expect(page.locator("#environment-result")).toContainText("GITHUB_TOKEN");
    await expect(page.locator("body")).not.toContainText("sensitive-test-value");
    await page.route("**/api/updateEnvironment", (route) => route.abort(), { times: 1 });
    await save.click();
    await expect(page.getByText(/Could not save environment/)).toBeVisible();
    await expect(rules).toHaveValue("AWS_*, *_TOKEN");
    await save.click();
    await expect(rules).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await open();
    await expect(rules).toHaveValue("AWS_*,*_TOKEN");
    await rules.fill("*");
    await expect(save).toBeDisabled();
    await page.getByLabel(/Allow all variables/).check();
    await save.click();
    await expect(rules).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 780 });
    await button("Settings").click();
    await page.getByLabel("Settings section").selectOption("Agents");
    await expect(rules).toHaveValue("*");
    await button("Reset section").click();
    await expect(rules).toHaveValue("");
    await button("Cancel").click();
    await open();
    await expect(rules).toHaveValue("*");
    await button("Reset section").click();
    await save.click();
    await expect(rules).toHaveCount(0);
    await open();
    await expect(rules).toHaveValue("");
  } finally {
    server.kill();
    await once(server, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});

for (const client of ["codex", "claude"]) {
  test(`${client} uses the saved masks for discovery, naming and conversation`, async ({
    page,
  }) => {
    const home = mkdtempSync("/tmp/spindle-env-launch-");
    installProviders(home, { recordEnvironment: true });
    const marker = join(home, "seen");
    const server = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
      env: {
        HOME: home,
        SPINDLE_HOME: home,
        SPINDLE_PORT: "17393",
        PATH: `${home}:${process.env.PATH}`,
        PROJECT_SAMPLE: "example",
        GITHUB_TEST_ONLY: "blocked",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    try {
      const [url] = await once(server.stdout, "data");
      await page.goto(String(url).trim());
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      await button("Settings").click();
      await button("Agents").click();
      await page.getByLabel("Environment variables", { exact: true }).fill("PROJECT_*");
      await button("Save changes").click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.getByRole("combobox", { name: "Client", exact: true }).selectOption(client);
      await expect(
        page.getByRole("combobox", { name: "Model", exact: true }).locator("option").nth(1),
      ).toBeAttached();
      await page.getByLabel("Message", { exact: true }).fill("Fixture launch");
      await button("Send").click({ timeout: 5000 });
      await expect(page.locator(".assistant")).toContainText(/Example response|Started sonnet/);
      await expect
        .poll(() => readFileSync(marker, "utf8").trim().split("\n"))
        .toEqual(
          expect.arrayContaining(["discovery:true:true", "title:true:true", "session:true:true"]),
        );
    } finally {
      server.kill();
      await once(server, "exit");
      rmSync(home, { recursive: true, force: true });
    }
  });
}
