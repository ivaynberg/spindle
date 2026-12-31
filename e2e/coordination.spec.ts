import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";

test("notices retry once, two CLI claims escalate and only a clean rescan resolves", async ({
  page,
}) => {
  const home = mkdtempSync("/tmp/sp-coord-");
  const { first, second } = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "e2e/conflicts-seed.mts", home], {
      encoding: "utf8",
    }),
  );
  const cwd = (id: string) => join(home, "w", id.replaceAll("-", "").slice(0, 20));
  const cli = (id: string, ...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, [join(cwd(id), ".spindle/spindle"), ...args], {
        encoding: "utf8",
      }),
    );
  const inbox = (id: string) => cli(id, "thread", "inbox");
  const db = new DatabaseSync(join(home, "spindle.sqlite"));
  db.exec(
    "CREATE TRIGGER fail_delivery BEFORE INSERT ON conflict_notices BEGIN SELECT RAISE(ABORT, 'test'); END",
  );
  const server = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: {
      PATH: process.env.PATH,
      HOME: home,
      SPINDLE_HOME: home,
      SPINDLE_PORT: process.env.COORD_PORT ?? "17443",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await page.goto(String((await once(server.stdout, "data"))[0]).trim());
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.getByRole("link", { name: "Add theme selector", exact: true }).click();
    await expect(button("1 possible conflict")).toBeVisible();
    expect(inbox(first)).toEqual([]);
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("automatic conflict");
    await page.getByRole("option", { name: /Automatic Conflict Coordination/ }).click();
    const setting = page.getByLabel("Automatic Conflict Coordination", { exact: true });
    await expect(setting).toBeFocused();
    await setting.selectOption("on");
    await button("Save changes").click();
    await button("1 possible conflict").click();
    await expect(button("Retry notices")).toBeVisible();
    db.exec("DROP TRIGGER fail_delivery");
    await button("Retry notices").click();
    await expect(page.locator(".conflict-view")).toContainText("Notices saved");
    await expect(page.locator(".conflict-view [data-delivery]")).toBeFocused();
    const [{ id }] = inbox(first);
    expect(inbox(second)).toMatchObject([{ id, state: "waiting" }]);
    cli(first, "conflict", "claim", id);
    cli(second, "conflict", "claim", id);
    await expect(button("Decide in thread")).toBeVisible();
    await button("Decide in thread").click();
    await expect(button("Send decision to both")).toBeDisabled();
    await button("Settings").click();
    await button("Experimental").click();
    await page.getByLabel("Decision Inbox", { exact: true }).selectOption("on");
    await button("Save changes").click();
    await page.getByRole("button", { name: /^Decision Inbox/ }).click();
    await button("Reorganize Settings").click();
    await button("Send decision to both").click();
    await expect(page.locator(".decision-list")).toContainText("All caught up");
    await expect(
      page.locator(".decision-list").getByText(/Decision shared.*Reorganize Settings/),
    ).toBeFocused();
    for (const thread of [first, second])
      expect(inbox(thread)).toMatchObject([{ id, state: "chosen", owner: second }]);
    await page.getByRole("link", { name: "Add theme selector", exact: true }).click();
    await button("1 possible conflict").click();
    await expect(page.locator(".conflict-view")).toContainText("Decision shared");
    writeFileSync(
      join(cwd(second), "acme--web/src/Settings.tsx"),
      "<Panel>\n  <Preferences />\n</Panel>\n",
    );
    await button("Refresh").click();
    await expect(page.locator(".conflict-view")).toContainText("Resolved");
    expect(inbox(first)).toMatchObject([{ id, state: "resolved" }]);
    await button("Settings").click();
    await button("Experimental").click();
    await page.getByLabel("Conflict Prediction", { exact: true }).selectOption("off");
    await expect(setting).toHaveValue("off");
    await expect(setting).toBeDisabled();
    await button("Save changes").click();
    await expect(page.locator("#conflict-trigger")).toHaveCount(0);
    expect(inbox(second)).toEqual([]);
  } finally {
    db.close();
    server.kill();
    await once(server, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
