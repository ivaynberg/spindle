import { spawn } from "node:child_process";
import { once } from "node:events";
import { expect, test } from "@playwright/test";

test("opt-in, denial, recovery and replay across reload", async ({ page }) => {
  const child = spawn(process.execPath, ["--import", "tsx", "tools/demo-5a.mjs", "15785"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const [data] = await once(child.stdout, "data");
    const { url } = JSON.parse(String(data));
    await page.addInitScript(() => {
      Object.defineProperty(window, "Notification", {
        value: class {
          static get permission() {
            return localStorage.permission ?? "default";
          }
          static async requestPermission() {
            localStorage.prompts = String(Number(localStorage.prompts ?? 0) + 1);
            localStorage.permission = "denied";
            return "denied";
          }
          constructor(_: string, options: NotificationOptions) {
            localStorage.alerts = (localStorage.alerts ?? "") + options.body;
          }
        },
      });
    });
    let token = 0,
      acked = 0;
    const pending: string[] = [];
    await page.route("**/api/takeNotice", (route) => {
      const identity = pending.shift();
      return route.fulfill({
        json: {
          result: {
            data: identity
              ? {
                  identity,
                  token: String(++token),
                  task: "A",
                  kind: identity.startsWith("ci") ? "check" : "comment",
                  repo: "acme/web",
                  number: 33,
                  label: identity,
                }
              : null,
          },
        },
      });
    });
    await page.route("**/api/acknowledgeNotice", (route) => {
      acked++;
      return route.fulfill({ json: { result: {} } });
    });
    await page.goto(url);
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    const toggle = (name: string) => page.getByRole("switch", { name });
    await click("Settings");
    await click("Notifications");
    await toggle("CI failures · In-app").click();
    await toggle("CI failures · macOS").click();
    await toggle("PR review comments · macOS").click();
    expect(await page.evaluate(() => localStorage.prompts)).toBeUndefined();
    await click("Save changes");
    const toast = page.locator(".pr-toast");
    await expect(toast).toContainText("macOS alerts are off");
    async function send(...events: string[]) {
      const expected = acked + events.length;
      pending.push(...events);
      await page.evaluate(() => window.dispatchEvent(new Event("spindle-pulls")));
      await expect.poll(() => acked).toBe(expected);
    }
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("spindle-pulls"));
    });
    await expect(toast).toHaveCount(0);
    pending.push("ci1", "comment1", "ci1", "comment1");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("spindle-pulls"));
    });
    await page.waitForTimeout(150);
    expect(acked).toBe(0);
    await page.evaluate(() => {
      Reflect.deleteProperty(document, "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => acked).toBe(4);
    await expect(toast).toContainText("comment1");
    await click("Dismiss notification");
    await expect(toast).toContainText("macOS alerts are off");
    await click("Dismiss notification");
    await expect(toast).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.alerts)).toBeUndefined();
    await page.reload();
    await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("notifications");
    await page.keyboard.press("Enter");
    await expect(page.getByText("macOS permission · Denied")).toBeVisible();
    await expect(toggle("CI failures · In-app")).toHaveAttribute("aria-checked", "false");
    await click("Reset section");
    await expect(toggle("CI failures · In-app")).toHaveAttribute("aria-checked", "true");
    await click("Cancel");
    await page.evaluate(() => {
      localStorage.permission = "granted";
    });
    await send("ci1", "comment1", "ci2", "comment2", "ci2", "comment2");
    await expect(toast).toContainText("comment2");
    await click("Dismiss notification");
    await expect(toast).toHaveCount(0);
    expect(await page.evaluate(() => [localStorage.alerts, localStorage.prompts])).toEqual([
      "acme/web#33 · ci2acme/web#33 · comment2",
      "1",
    ]);
  } finally {
    const exit = once(child, "exit");
    child.kill();
    await exit;
  }
});
