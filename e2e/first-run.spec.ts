import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { installProviders } from "./providers";

for (const agents of [[], ["codex"], ["claude"], ["codex", "claude"]]) {
  test(`launch with ${agents.join(" and ") || "neither agent"}`, async ({ page }) => {
    const home = mkdtempSync("/tmp/spindle-first-");
    installProviders(home);
    symlinkSync(process.execPath, join(home, "node"));
    for (const key of ["codex", "claude"]) if (!agents.includes(key)) rmSync(join(home, key));
    const child = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
      env: {
        ...process.env,
        HOME: home,
        PATH: `${home}:/usr/bin:/bin`,
        SPINDLE_HOME: home,
        SPINDLE_PORT: "17673",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    try {
      const [url] = await once(child.stdout, "data");
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const notice = page.getByText("No agent installed");
      const client = page.getByRole("combobox", { name: "Client", exact: true });
      const message = page.getByLabel("Message", { exact: true });
      const checked = page.waitForResponse((r) => r.url().includes("/installedAgents"));
      await page.goto(String(url).trim());
      expect(await (await checked).json()).toEqual({
        result: { data: { codex: agents.includes("codex"), claude: agents.includes("claude") } },
      });
      await expect(client).toHaveValue("fixture");
      if (agents.length) {
        await button("Settings").click();
        await button("Agents").click();
        await expect(page.getByText("Installed", { exact: true })).toHaveCount(agents.length);
        await button("Cancel").click();
        await expect(notice).toHaveCount(0);
        if (agents.length === 2) {
          writeFileSync(join(home, "mode"), "fail");
          await message.fill("Keep this draft");
          await client.selectOption("claude");
          await expect(page.getByRole("alert")).toContainText("CLI sign-in");
          writeFileSync(join(home, "mode"), "ok");
          await button("Retry").click();
          await expect(button("Send")).toBeEnabled();
          await expect(message).toHaveValue("Keep this draft");
        }
        return;
      }
      await expect(notice).toBeVisible();
      await button("Dismiss").click();
      await expect(message).toBeFocused();
      await message.fill("Draft a release note");
      await client.selectOption("codex");
      await expect(page.getByRole("alert")).toContainText("Codex was not found");
      await client.selectOption("fixture");
      await button("Send").click();
      await expect(page).toHaveURL(/thread\//);
      await page.getByRole("link", { name: "New thread" }).click();
      await button("Set up agents").click();
      await expect(page.getByText("Not found", { exact: true })).toHaveCount(2);
      await page.route("**/api/installedAgents**", (route) => route.abort(), { times: 1 });
      await button("Check again").press("Enter");
      await expect(page.getByText(/Couldn’t check the server/)).toBeVisible();
      await expect(button("Check again")).toBeFocused();
      installProviders(home);
      await button("Check again").click();
      await expect(page.getByText("Installed", { exact: true })).toHaveCount(2);
      await page.keyboard.press("Escape");
      await expect(button("Settings")).toBeFocused();
      await button("Settings").click();
      await button("Agents").click();
      await page.getByLabel("Default agent").selectOption("claude");
      await button("Save changes").click();
      await expect(notice).toHaveCount(0);
      await expect(client).toHaveValue("claude");
      await message.fill("Review release notes");
      await expect(button("Send")).toBeEnabled();
    } finally {
      child.kill();
      if (child.exitCode === null && child.signalCode === null) await once(child, "exit");
      rmSync(home, { recursive: true, force: true });
    }
  });
}
