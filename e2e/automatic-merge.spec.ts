import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openSession } from "./session";

test("automatic diamond rechecks heads, recovers and stops on policy change", async ({ page }) => {
  const port = "14865";
  const start = (...args: string[]) =>
    spawn(process.execPath, ["--import", "tsx", ...args], {
      stdio: ["ignore", "pipe", "inherit"],
    });
  let child = start("tools/demo-5a.mjs", port, "--plan", "--eligibility");
  const { url, task, home } = JSON.parse(String((await once(child.stdout, "data"))[0]));
  const file = (name: string) => join(home, name);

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
    update("api", 41, { state: "OPEN" });
    update("api", 82, { results: ["FAILURE"] });
    await open(url);
    const refresh = page.getByRole("button", { name: "Refresh", exact: true });
    await refresh.click();
    // Refresh and dependency review finish independently. Opening the dialog
    // before both results arrive invalidates its captured plan version.
    const stream = page.locator(".task-overview summary").filter({ hasText: "Stream CSV" });
    await expect(stream).toContainText("Contract tests · failed");
    const plan = page.locator(".merge-policy");
    await expect(plan).toHaveAttribute("data-plan-status", "ready");

    const policy = page.getByLabel("Merges for this task");
    async function change(auto: boolean) {
      await expect(plan).toHaveAttribute("data-plan-status", "ready");
      await policy.selectOption(auto ? "automatic" : "manual");
      await page
        .getByRole("button", { name: auto ? "Change policy" : "Stop and clear approval" })
        .click();
      await expect(page.locator(".merge-policy [role=status]")).toBeFocused();
      await expect(policy).toHaveValue(auto ? "automatic" : "manual");
    }
    async function approve() {
      await page.getByRole("button", { name: "Review plan", exact: true }).click();
      await page.getByRole("button", { name: "Approve automatic merges" }).click();
      await expect(page.locator(".merge-policy [role=status]")).toBeFocused();
    }
    const writes = () =>
      readFileSync(file("writes"), "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Order history");
    await page.getByRole("option", { name: /Task · Waiting for delivery/ }).click();
    await policy.selectOption("automatic");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".merge-policy dialog")).toHaveCount(0);
    await expect(policy).toHaveValue("manual");
    writeFileSync(file("queue-web-96"), "");
    await change(true);
    expect(existsSync(file("writes"))).toBe(false);
    await approve();
    await expect(page.getByText("Merge attempt · Queued")).toHaveCount(1, { timeout: 12000 });
    expect(writes().map((w) => w.id)).toEqual(["acme/api-41", "acme/web-96"]);
    update("api", 82, { state: "CLOSED" });
    await refresh.click();
    await expect(page.getByText(/Closed · blocked/).first()).toBeVisible();
    await stop();
    child = start(
      "--eval",
      `process.env.PATH=process.argv[1]+':'+process.env.PATH;import('@spindle/api-server').then(({serve})=>serve(process.argv[1]+'/spindle.sqlite','apps/web/dist',${port},url=>console.log(url)))`,
      home,
    );
    // Use only the disposable GitHub fixture on restart.
    const link = String((await once(child.stdout, "data"))[0]).trim();
    await open(link);

    await refresh.click();
    await expect(page.getByText("Merge attempt · Queued")).toHaveCount(1);
    expect(writes()).toHaveLength(2);
    update("web", 96, { state: "MERGED", mergeQueueEntry: null });
    await refresh.click();
    await expect(page.getByText("Merge attempt · Merged")).toHaveCount(2);
    await page
      .getByRole("button", { name: /Recover PR/ })
      .first()
      .click();
    await page.getByRole("button", { name: "Reopen", exact: true }).click();
    await page.getByRole("button", { name: "Reopen PR" }).click();
    await expect(page.getByText(/Contract tests · failed/).first()).toBeVisible();
    const head = "b".repeat(40);
    update("api", 82, { headRefOid: head, results: ["SUCCESS"], reviewHead: "a".repeat(40) });
    await refresh.click();
    await expect(page.getByText(/Approval required on this head/).first()).toBeVisible();
    expect(writes()).toHaveLength(2);
    update("api", 82, { reviewHead: head });
    await refresh.click();
    await expect(page.getByText("Merge attempt · Merged")).toHaveCount(3);
    expect(writes()[2].head).toBe(head);
    await change(false);
    update("web", 99, { headRefOid: "c".repeat(40), results: ["SUCCESS", "SUCCESS", "SUCCESS"] });
    await refresh.click();
    const release = page.locator(".task-overview summary").filter({ hasText: "Enable export" });
    await expect(release).toContainText("acme/web #99 · cccccccc");
    await expect(release).toContainText("Waiting for an approved delivery plan");
    await change(true);
    expect(writes()).toHaveLength(3);
    await approve();
    await expect(page.getByText("Merge attempt · Merged")).toHaveCount(4);
    expect(writes().map((w) => w.id)).toEqual([
      "acme/api-41",
      "acme/web-96",
      "acme/api-82",
      "acme/web-99",
    ]);
    expect(existsSync(file("pushes"))).toBe(false);
  } finally {
    if (child.exitCode === null && !child.signalCode) await stop();
    if (/^\/tmp\/spindle-demo-[a-zA-Z0-9]+$/.test(home))
      rmSync(home, { recursive: true, force: true });
  }
});
