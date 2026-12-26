import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

for (const queued of [false, true]) {
  test(`manual merge survives interrupted submission · queued=${queued}`, async ({ page }) => {
    const port = "14863";
    const start = (...args: string[]) =>
      spawn(process.execPath, ["--import", "tsx", ...args], {
        stdio: ["ignore", "pipe", "inherit"],
      });
    let child = start("tools/demo-5a.mjs", port, "--plan", "--eligibility");
    const { url, task, home } = JSON.parse(String((await once(child.stdout, "data"))[0]));
    const file = (name: string) => join(home, name);
    const flag = (name: string) => writeFileSync(file(name), "");
    function update(project: string, n: number, patch: Record<string, unknown>) {
      const path = file(project + ".json");
      const rows = JSON.parse(readFileSync(path, "utf8"));
      Object.assign(
        rows.find((p: { number: number }) => p.number === n),
        patch,
      );
      writeFileSync(path, JSON.stringify(rows));
    }
    const stop = async () => {
      const exited = once(child, "exit");
      child.kill("SIGKILL");
      await exited;
    };
    async function open(link: string) {
      await openSession(page, link);
      await page.goto(new URL("/task/" + task, link).href);
    }
    try {
      update("api", 82, { results: ["FAILURE"] });
      await open(url);
      const refresh = page.getByRole("button", { name: "Refresh", exact: true });
      await refresh.click();
      await page.getByRole("link", { name: /Delivery conversation/ }).click();
      await page.getByText("Approve revision 1").click();
      await page
        .getByRole("link", { name: /Task overview/ })
        .first()
        .click();
      const row = page.locator(".task-overview summary").filter({ hasText: "Export menu" });
      await expect(row).toContainText("Eligible");
      await row.click();
      const button = page.getByRole("button", { name: /Merge acme\/web #96/ });
      const confirm = page.getByRole("button", { name: "Confirm merge" });
      await button.click();
      await page.keyboard.press("Escape");
      await expect(button).toBeFocused();
      expect(existsSync(file("writes"))).toBe(false);
      await button.click();
      update("web", 96, { headRefOid: "b".repeat(40) });
      await confirm.click();
      await expect(page.getByText(/Head or target changed/)).toBeVisible();
      await expect(row).toBeFocused();
      expect(existsSync(file("writes"))).toBe(false);
      await expect(row).toContainText("Eligible");
      await button.click();
      update("web", 96, { results: ["FAILURE"] });
      await confirm.click();
      await expect(row).toContainText("Contract tests · failed");
      expect(existsSync(file("writes"))).toBe(false);
      update("web", 96, { results: ["SUCCESS"] });
      await refresh.click();
      await expect(row).toContainText("Eligible");
      await page
        .getByRole("button", { name: /Commands/ })
        .first()
        .click();
      await page.getByRole("combobox", { name: "Search commands" }).fill("merge");
      await expect(page.locator("#choices").getByRole("option")).toHaveCount(1);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog")).toContainText("b".repeat(40));
      flag("interrupt");
      if (queued) flag("queue");
      await confirm.click();
      await expect.poll(() => existsSync(file("accepted"))).toBe(true);
      await stop();
      flag("offline");
      child = start(
        "--eval",
        `process.env.PATH=process.argv[1]+':'+process.env.PATH;import('@spindle/api-server').then(({serve})=>serve(process.argv[1]+'/spindle.sqlite','apps/web/dist',${port},url=>console.log(url)))`,
        home,
      );
      // Use only the disposable GitHub fixture on restart.
      const link = String((await once(child.stdout, "data"))[0]).trim();
      await open(link);
      await expect(page.getByText(/Merge attempt · Unverified/)).toBeVisible();
      unlinkSync(file("offline"));
      await refresh.click();
      await expect(
        page.getByText("Merge attempt · " + (queued ? "Queued" : "Merged")),
      ).toBeVisible();
      await refresh.click();
      await expect(row).toContainText(queued ? "Merge queued" : "Merged");
      await expect(button).toHaveCount(0);
      if (queued) {
        update("web", 96, { mergeQueueEntry: null, state: "MERGED" });
        await refresh.click();
        await expect(page.getByText("Merge attempt · Merged")).toBeVisible();
      }
      expect(readFileSync(file("writes"), "utf8").trim()).toEqual(
        JSON.stringify({ id: "acme/web-96", head: "b".repeat(40), queued }),
      );
    } finally {
      if (child.exitCode === null && !child.signalCode) await stop();
      if (/^\/tmp\/spindle-demo-[a-zA-Z0-9]+$/.test(home))
        rmSync(home, { recursive: true, force: true });
    }
  });
}
