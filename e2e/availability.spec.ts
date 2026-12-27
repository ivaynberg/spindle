import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

async function start(home: string) {
  const child = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      `
    import {serve} from "@spindle/api-server";
    const stop=serve(process.env.DB,process.env.WEB,Number(process.env.SPINDLE_UI_TEST_PORT ?? 15761), url => process.send(url));
    process.once("disconnect",stop);
  `,
    ],
    {
      env: {
        ...process.env,
        SPINDLE_ORGS: "",
        DB: join(home, "test.sqlite"),
        WEB: join(home, "web"),
      },
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    },
  );
  const [data] = await Promise.race([
    once(child, "message"),
    once(child, "exit").then(() => {
      throw Error("Fixture server failed to start");
    }),
  ]);
  return {
    url: String(data).trim(),
    stop: async () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const done = once(child, "exit");
      child.disconnect();
      await done;
    },
  };
}
test("standalone recovery and coherent UI updates preserve a single history and unsent draft", async ({
  page,
  context,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-ui-"));
  cpSync("apps/web/dist", join(home, "web"), { recursive: true });
  let server = await start(home);
  try {
    await openSession(page, server.url);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    const manifest = await page.evaluate(async () => (await fetch("/manifest.webmanifest")).json());
    expect(manifest).toMatchObject({ id: "/", scope: "/", start_url: "/", display: "standalone" });
    for (const size of [192, 512]) {
      const icon = manifest.icons.find(
        (item: { sizes: string }) => item.sizes === `${size}x${size}`,
      );
      const dimensions = await page.evaluate(async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        return [img.naturalWidth, img.naturalHeight];
      }, icon.src);
      expect(dimensions).toEqual([size, size]);
    }
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("fixture");
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    await message.fill("Export orders");
    await message.press("Enter");
    await expect(page.locator(".user")).toHaveCount(1);
    const thread = page.url();
    await page.close();
    const app = await context.newPage();
    await app.goto(thread);
    await expect(app.locator(".assistant")).toContainText("your files.");
    await server.stop();
    await expect(app.getByText("spindle serve", { exact: true })).toBeVisible();
    await app.getByRole("button", { name: "Retry", exact: true }).click();
    await app.reload();
    await expect(app.getByRole("heading", { name: "Can’t connect to Spindle" })).toBeVisible();
    const retry = app.getByRole("button", { name: "Retry" });
    await retry.click();
    await expect(app.getByText(/Still disconnected/)).toBeVisible();
    server = await start(home);
    await retry.click();
    const link = app.getByLabel("Launch link");
    await expect(app.getByText(/Open the launch link printed/)).toHaveCount(0);
    await link.fill("https://example.org/#bad");
    await app.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(app.getByText(/Check the link/)).toBeVisible();
    await link.fill(server.url);
    await app.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(app.getByText("Connected", { exact: true })).toBeVisible();
    await expect(app).toHaveURL(thread);
    const draft = app.getByRole("textbox", { name: "Message", exact: true });
    await draft.fill("Please test quoted fields");
    // Publish only after the post-login probe has read the previous build.
    await app.waitForFunction(
      () => performance.getEntriesByName(new URL("/index.html", location.href).href).length > 0,
      undefined,
      { timeout: 10000 },
    );
    const index = join(home, "web", "index.html");
    const updated = readFileSync(index, "utf8").replace(
      /\/assets\/index-[\w-]+\.(js|css)/g,
      (file, ext) => {
        const next = `/assets/next.${ext}`;
        copyFileSync(join(home, "web", file), join(home, "web", next));
        return next;
      },
    );
    writeFileSync(index, updated);
    // A first check can still be in flight immediately after sign-in.
    const later = app.getByRole("button", { name: "Later", exact: true });
    await expect
      .poll(async () => {
        if (await later.isVisible()) return true;
        await app.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        return false;
      })
      .toBe(true);
    await later.click();
    await expect(draft).toBeFocused();
    await app.getByRole("button", { name: "Update available" }).click();
    await app
      .locator("input[type=file]")
      .setInputFiles({ name: "draft.txt", mimeType: "text/plain", buffer: Buffer.from("sample") });
    const reload = app.getByRole("button", { name: "Reload", exact: true });
    await reload.focus();
    await reload.press("Enter");
    await expect(app.getByText(/remove unsent attachments/)).toBeVisible();
    await expect(reload).toBeFocused();
    await app.getByRole("button", { name: "Remove draft.txt" }).click();
    const css = join(home, "web/assets/next.css");
    const styles = readFileSync(css);
    rmSync(css);
    await reload.click();
    await expect(app.getByText(/Update unavailable/)).toBeVisible();
    await expect(draft).toHaveValue("Please test quoted fields");
    writeFileSync(css, styles);
    // WebKit can bypass route interception on worker-controlled pages.
    // Hold the asset check until the user opens a dialog with unsaved edits.
    await app.evaluate(() => {
      const original = window.fetch;
      window.fetch = async (input, init) => {
        if (input === "/assets/next.css" && init?.method === "HEAD") {
          window.fetch = original;
          await new Promise((resolve) =>
            window.addEventListener("release-check", resolve, { once: true }),
          );
        }
        return original(input, init);
      };
    });
    await reload.click();
    await expect(app.getByRole("button", { name: "Checking…" })).toBeVisible();
    await app.getByRole("button", { name: "Settings", exact: true }).click();
    const settings = app.getByRole("dialog");
    await settings.getByRole("button", { name: "Dark", exact: true }).click();
    await app.evaluate(() => window.dispatchEvent(new Event("release-check")));
    await expect(reload).toBeEnabled();
    await expect(settings.getByRole("button", { name: "Dark", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await settings.getByRole("button", { name: "Cancel", exact: true }).click();
    await reload.click();
    await expect(app.locator('script[src="/assets/next.js"]')).toHaveCount(1);
    await expect(app.locator('link[href="/assets/next.css"]')).toHaveCount(1);
    await expect(draft).toHaveValue("Please test quoted fields");
    await expect(app.locator(".user")).toHaveCount(1);
    await expect(app.locator(".assistant")).toHaveCount(1);
    await expect(app.locator(".availability")).toHaveCount(0);
    expect(await app.evaluate(() => caches.keys())).toEqual([]);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
