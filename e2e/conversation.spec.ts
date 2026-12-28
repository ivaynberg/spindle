import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { installProviders } from "./providers";
import { openSession } from "./session";

async function launch(home: string, path = process.env.PATH, owners = "", direct = false) {
  const child = spawn(
    process.execPath,
    ["--import", "tsx", ...(direct ? ["apps/server/index.ts"] : ["apps/cli/index.ts", "serve"])],
    {
      env: {
        ...process.env,
        PATH: path,
        SPINDLE_ORGS: owners,
        SPINDLE_HOME: home,
        SPINDLE_PORT: process.env.SPINDLE_TEST_PORT ?? "14321",
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const url = await Promise.race([
    once(child.stdout, "data").then(([data]) => String(data).trim()),
    once(child, "exit").then(() => {
      throw Error("Launch failed");
    }),
  ]);
  return {
    url,
    stop: async (signal: NodeJS.Signals = "SIGTERM") => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exit = once(child, "exit");
      child.kill(signal);
      await exit;
    },
  };
}
test("replay a disconnected turn and recover after restart", async ({ page, context }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-test-"));
  installProviders(home);
  let server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    const origin = new URL(server.url).origin;
    expect(
      (
        await page.request.get(`${origin}/api/list`, { headers: { "x-spindle": "browser" } })
      ).status(),
    ).toBe(403);
    await page.goto(server.url);
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    expect(
      (
        await page.request.get(`${origin}/api/list`, {
          headers: { "x-spindle": "browser", Origin: "https://example.org" },
        })
      ).status(),
    ).toBe(403);
    const choice = page.getByRole("combobox", { name: "Client", exact: true });
    await choice.selectOption("codex");
    await page.reload();
    await expect(choice).toHaveValue("codex");
    await choice.selectOption("fixture");
    await page.getByRole("textbox", { name: "Message", exact: true }).fill("Test persistence");
    await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
    await page.getByRole("textbox", { name: "Message", exact: true }).press("Enter");
    await expect(page.locator(".user")).toHaveText("Test persistence");
    await expect(choice).toHaveCount(0);
    const thread = page.url();
    await context.setOffline(true);
    await page.goto("about:blank");
    await context.setOffline(false);
    await page.goto(thread);
    await expect(page.locator(".assistant")).toContainText("your files.");

    await expect(page.locator(".turn-time")).toContainText("Worked for");
    await page.getByRole("textbox", { name: "Message", exact: true }).fill("Another turn");
    await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
    await page.getByRole("textbox", { name: "Message", exact: true }).press("Enter");
    await expect(page.locator(".user")).toHaveCount(2);
    await page.getByRole("textbox", { name: "Message", exact: true }).fill("Keep this draft");
    await server.stop();
    server = await launch(home);
    await expect(page.getByText("Sign in again")).toBeVisible();
    const fresh = await context.newPage();
    await fresh.goto(server.url);
    await expect(fresh.getByText("Connected", { exact: true })).toBeVisible();
    await fresh.close();
    await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue(
      "Keep this draft",
    );
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await page.goto(thread);
    await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue(
      "Keep this draft",
    );
    await expect(page.locator(".user")).toHaveText(["Test persistence", "Another turn"]);
    await expect(page.locator(".assistant")).toHaveText([/your files\./, /your files\./]);
    const headers = page.getByRole("button", { name: /Worked for/ });
    await expect(headers).toHaveCount(2);
    await headers.first().click();
    await expect(headers.first()).toHaveAttribute("aria-expanded", "true");
    await expect(headers.last()).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".turn-history .work-entry")).toHaveCount(2);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
test("recover a failed prompt without resending or overwriting a draft", async ({ page }, info) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-failure-"));
  writeFileSync(
    join(home, "claude"),
    `#!/bin/sh
read line
case "$line" in
 *control_request*) echo '{"type":"control_response","response":{"request_id":"models","subtype":"success","response":{"current_permission_mode":"auto","models":[{"value":"sonnet","displayName":"Sonnet"}]}}}';;
 *) exit 1;;
esac
`,
    { mode: 0o700 },
  );
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("claude");
    const editor = page.getByRole("textbox", { name: "Message", exact: true });
    await editor.fill(
      "Explain how the checkout flow works across the client and backend repositories",
    );
    const send = page.getByRole("button", { name: "Send" });
    await expect(send).toBeEnabled();
    await send.click();
    await expect(page.getByRole("alert")).toContainText("sign-in");
    const review = page.getByRole("button", { name: "Review last prompt" });
    await editor.fill("Keep my draft");
    await expect(review).toBeDisabled();
    await page.getByRole("link", { name: "New thread" }).click();
    const savedThread = page.getByRole("link", { name: /Explain how/ });
    const excerpt = "Explain how the checkout flow works across the client a…";
    await expect(savedThread).toHaveAccessibleName(excerpt);
    await expect(savedThread).toHaveAccessibleDescription(/^Explain how.* · EA, /);
    await expect(savedThread).toHaveAttribute("title", /^Explain how.* · EA, /);
    await savedThread.click();
    await expect(editor).toHaveValue("Keep my draft");
    await editor.fill("");
    await review.click();
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue(/^Explain how/);
    await expect(page.locator(".user")).toHaveCount(1);
    await page.screenshot({ path: info.outputPath("failure-light.png") });
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await page.screenshot({ path: info.outputPath("failure-dark.png") });
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
test("furnish two repositories and start an isolated sibling", async ({ page }, info) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-task-"));
  const { execFileSync } = await import("node:child_process");
  const git = (...args: string[]) => execFileSync("git", args, { cwd: home, stdio: "ignore" });
  git("init", "-b", "main", "seed");
  git(
    "-C",
    "seed",
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.test",
    "commit",
    "--allow-empty",
    "-m",
    "Initial",
  );
  for (const name of ["api", "web"])
    git("clone", "--bare", "seed", `repositories/acme/${name}.git`);
  const server = await launch(home);
  try {
    await page.goto(server.url);
    await page
      .getByRole("textbox", { name: "Message", exact: true })
      .fill("Coordinate checkout changes");
    await page.getByRole("button", { name: "Send" }).click();
    const inspector = page.locator("aside");
    await inspector.getByText("Add repository").click();
    const first = page.url();
    for (const repo of ["api", "web"]) {
      await inspector.getByLabel("Repository", { exact: true }).fill(repo);
      await inspector.getByRole("button", { name: "Furnish checkout" }).click();
      await expect(
        inspector.locator(".checkout strong", { hasText: `acme/${repo}` }),
      ).toBeVisible();
    }
    await expect(inspector.locator(".task-name")).toBeVisible();
    await inspector.getByText("Add thread to this task").click();
    await page.getByLabel("Message", { exact: true }).fill("Update API");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(inspector.getByText("Task · 2 threads")).toBeVisible();
    await expect(inspector.locator(".checkout")).toHaveCount(0);
    await inspector.getByText("Add repository").click();
    await inspector.getByLabel("Repository", { exact: true }).fill("api");
    await inspector.getByText("Furnish checkout").click();
    await expect(inspector.locator(".checkout")).toHaveCount(1);
    await inspector.getByText("Add repository").click();
    await page.screenshot({ path: info.outputPath("siblings.png") });
    await page.setViewportSize({ width: 940, height: 800 });
    await page.getByRole("button", { name: "Inspector" }).press("Enter");
    await expect(inspector.getByText("Add repository")).toBeVisible();
    await expect(inspector.getByText("Add thread to this task")).toBeVisible();
    await page.getByRole("button", { name: "Close" }).press("Enter");
    await page.setViewportSize({ width: 1280, height: 800 });
    await inspector.getByRole("link", { name: "Coordinate checkout changes" }).click();
    await expect(page).toHaveURL(first);
    await expect(inspector.locator(".checkout")).toHaveCount(2);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
test("review stale lines, cancel discard and explicitly reopen", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-life-"));
  const { execFileSync } = await import("node:child_process");
  const git = (...args: string[]) => execFileSync("git", args, { cwd: home, stdio: "ignore" });
  git("init", "-b", "main", "seed");
  writeFileSync(join(home, "seed", "note.txt"), "original\n");
  git("-C", "seed", "add", ".");
  git(
    "-C",
    "seed",
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.test",
    "commit",
    "-m",
    "base",
  );
  git("clone", "--bare", "seed", "repositories/team/api.git");
  const server = await launch(home);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  try {
    await page.goto(server.url);
    await page.getByRole("textbox", { name: "Message", exact: true }).fill("Review my patch");
    await button("Send").click();
    await page.getByText("Add repository").click();
    await page.getByLabel("Repository", { exact: true }).fill("api");
    await button("Furnish checkout").click();
    await expect(page.locator(".checkout")).toHaveCount(1);
    await expect(
      page
        .locator("aside p")
        .filter({ hasText: /^Status/ })
        .locator("b"),
    ).toHaveText("Waiting");
    const key = page.url().split("/").at(-1)?.replaceAll("-", "").slice(0, 20) ?? "";
    const path = join(home, "w", key, "team--api", "note.txt");
    writeFileSync(path, "first edit\n");
    await button("Review changes").click();
    await page.getByLabel("Comparison").selectOption("uncommitted");
    await page.getByText("+first edit", { exact: false }).click();
    await expect(button("Settings")).toHaveAttribute("title", "Settings");
    await page.getByLabel("Line comment").fill("Keep this change");
    await button("Side by side").click();
    await button("Save draft").click();
    writeFileSync(path, "second edit\n");
    await button("Send review (1)").click();
    await expect(page.getByRole("alert")).toContainText("Review changed");
    await button("Remove").click();
    await button("Close review").click();
    for (const choice of ["Cancel settlement", "Discard changes and settle"]) {
      await button("Thread actions…").click();
      await button("Settle thread…").click();
      await expect(page.getByRole("dialog", { name: "Settle thread?" })).toContainText("note.txt");
      await button(choice).click();
      if (choice === "Cancel settlement")
        expect((await import("node:fs")).readFileSync(path, "utf8")).toBe("second edit\n");
    }
    await expect(button("Reopen thread")).toBeVisible();
    await page.reload();
    await expect(page.locator(".user")).toHaveText("Review my patch");
    expect((await import("node:fs")).existsSync(path)).toBe(false);
    const id = page.url().split("/").at(-1);
    const headers = {
      Authorization: await page.evaluate(() => `Bearer ${localStorage.spindleSession}`),
    };
    const url = new URL(page.url()).origin;
    const read = await page.request.get(`${url}/api/commands`, {
      params: { input: JSON.stringify(id) },
      headers,
    });
    const retry = await page.request.post(`${url}/api/retryCommands`, {
      data: JSON.stringify(id),
      headers: { ...headers, "Content-Type": "application/json" },
    });
    for (const response of [read, retry])
      expect(await response.text()).toContain("Workspace unavailable");
    expect(existsSync(join(home, "w", key))).toBe(false);
    await button("Reopen thread").click();
    await expect(button("Review changes")).toBeVisible();
    expect((await import("node:fs")).readFileSync(path, "utf8")).toBe("original\n");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
test("completed activity folds under the elapsed header and reopens with the keyboard", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-stream-"));
  const server = await launch(home);
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("fixture");
    const editor = page.getByRole("textbox", { name: "Message", exact: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await editor.fill("Stream a turn");
    await editor.press("Enter");
    const activity = page.locator(".activity").first();
    await expect(activity).toContainText("Waiting for Simulated");
    await expect(activity).toContainText("Thinking");
    await expect(activity.locator(".activity-sweep")).toHaveCSS("display", "none");
    await expect(activity.locator(".lucide-brain").first()).toBeVisible();
    const group = activity.getByRole("button");
    // A simulated tool runs for 280 ms. Sample the live label and its reduced-motion
    // style in the same frame so assertion backoff cannot skip the whole call.
    const animation = await page.waitForFunction(
      () => {
        const label = document.querySelector(".activity button .live-label");
        if (label?.textContent === "Reading conversation")
          return getComputedStyle(label).animationName;
      },
      undefined,
      { timeout: 5000 },
    );
    expect(await animation.jsonValue()).toBe("none");
    await group.press("Enter");
    await expect(activity.locator("summary")).toHaveCount(3);
    await expect(group).toHaveAttribute("aria-expanded", "true");
    const entry = activity.locator("summary").last();
    await entry.press("Space");
    await expect(activity.getByText("Simulated agent ready")).toBeVisible();
    await expect(page.locator(".turn-time")).toContainText("Worked for");
    const header = page.getByRole("button", { name: /Worked for \d+s/ });
    await expect(header).toHaveAttribute("aria-expanded", "false");
    await expect(header).toBeFocused();
    await expect(page.locator(".work-list")).toHaveCount(0);
    await expect(page.locator(".assistant")).toContainText("your files.");
    await header.press("Enter");
    await expect(page.locator(".turn-history .lucide-brain")).toBeVisible();
    await expect(page.getByText("Checking the local conversation and session")).toBeVisible();
    const calls = page.locator(".turn-history summary");
    await expect(calls).toHaveText(["Read conversation", "Read session settings"]);
    await calls.last().press("Space");
    await expect(page.getByText("Simulated agent ready")).toBeVisible();
    await header.press("Space");
    await expect(calls).toHaveCount(0);
    await expect(page.locator(".assistant")).toBeVisible();
    expect(await page.locator("article").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await expect(page.locator(".live-label")).toHaveCount(0);
    await editor.fill("Simulate interrupted reply");
    await editor.press("Enter");
    await expect(page.getByRole("alert")).toContainText("Simulated interruption");
    await expect(page.locator(".activity button").last()).toContainText("Failed");
    await expect(page.locator(".assistant").last()).toContainText("I received");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("cancel then delete a failed single-thread task from the inspector", async ({ page }) => {
  const home = mkdtempSync("/tmp/sp-delete-");
  const server = await launch(home);
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("fixture");
    const editor = page.getByRole("textbox", { name: "Message", exact: true });
    await editor.fill("Simulate interrupted reply");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("Simulated interruption");
    const remove = page.getByRole("button", { name: "Delete task" });
    if (!(await remove.isVisible())) await page.getByRole("button", { name: "Inspector" }).click();
    await remove.click();
    await page.getByRole("dialog").getByText("Cancel").click();
    await expect(page.locator(".user")).toHaveText("Simulate interrupted reply");
    await remove.click();
    await page.getByRole("button", { name: "Delete task permanently" }).click();
    await expect(page).toHaveURL(new URL("/", server.url).href);
    await page.reload();
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await expect(page.getByText("Simulate interrupted reply")).toHaveCount(0);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("settings preview, preferences and server-wide GitHub trust survive the right boundaries", async ({
  page,
  context,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-settings-"));
  let server = await launch(home);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  try {
    await page.goto(server.url);
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    const message = page.getByLabel("Message", { exact: true });
    await message.fill("Draft");
    await expect(button("Settings")).toHaveAttribute("title", "Settings");
    await expect(button("Settings")).toHaveText("");
    await expect(button("Settings").locator("svg")).toBeVisible();
    await button("Settings").click();
    await button("Dark").click();
    await expect(page.locator("main")).toHaveClass("dark");
    await page.keyboard.press("Escape");
    await expect(button("Settings")).toBeFocused();
    await expect(page.locator("main")).not.toHaveClass("dark");
    await expect(message).toHaveValue("Draft");
    await button("Settings").click();
    await page.getByLabel("Send message with").selectOption("modifier");
    await button("Review").click();
    await page.getByLabel("Diff layout").selectOption("split");
    await button("GitHub").click();
    const org = page.getByLabel("Trusted GitHub owners");
    await org.fill("Acme-Test");
    await org.press("Enter");
    await org.fill("ACME-test");
    await button("Add").click();
    await expect(page.getByRole("alert")).toContainText("already");
    await button("Save changes").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await message.press("Enter");
    await expect(message).toHaveValue("Draft\n");
    const other = await context.newPage();
    await other.goto(page.url());
    await other.getByRole("button", { name: "Settings", exact: true }).click();
    await other.getByRole("button", { name: "GitHub", exact: true }).click();
    await other.getByLabel("Trusted GitHub owners").fill("second");
    await other.getByRole("button", { name: "Add", exact: true }).click();
    await button("Settings").click();
    await button("GitHub").click();
    await context.setOffline(true);
    await expect(page.getByText(/Server unavailable/)).toBeVisible();
    await expect(button("Reset section")).toBeDisabled();
    await context.setOffline(false);
    await button("Remove acme-test").click();
    await expect(org).toBeFocused();
    await button("Save changes").click();
    await expect(other.getByRole("button", { name: "Reload list" })).toBeVisible();
    await other.close();
    await page.goto("about:blank");
    await server.stop();
    server = await launch(home);
    await page.goto(server.url);
    await page.setViewportSize({ width: 390, height: 740 });
    await button("Settings").click();
    await page.getByLabel("Settings section").selectOption("GitHub");
    await expect(page.getByText(/Local only/)).toBeVisible();
    await page.getByLabel("Settings section").focus();
    await page.getByLabel("Settings section").selectOption("Review");
    await expect(page.getByLabel("Settings section")).toBeFocused();
    await expect(page.getByLabel("Diff layout")).toHaveValue("split");
  } finally {
    await server.stop();
    rmSync(home, { force: true, recursive: true });
  }
});

test("a later storage failure rolls back earlier preference writes", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-save-"));
  const server = await launch(home);
  try {
    await page.addInitScript(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "layout") throw Error("Storage full");
        write.call(this, key, value);
      };
    });
    await page.goto(server.url);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("Settings").click();
    await button("Dark").click();
    await button("Agents").click();
    await page.getByLabel("Default agent", { exact: true }).selectOption("claude");
    await button("Review").click();
    await page.getByLabel("Diff layout").selectOption("split");
    await button("Save changes").click();
    await expect(page.getByRole("alert")).toContainText("browser storage");
    await button("Cancel").click();
    await expect(page.getByRole("combobox", { name: "Client", exact: true })).toHaveValue(
      "fixture",
    );
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Client", exact: true })).toHaveValue(
      "fixture",
    );
    await expect(page.locator("main")).not.toHaveClass("dark");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("shimmer sweeps across status icons and text, then only tool labels", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-shimmer-"));
  const server = await launch(home);
  try {
    await page.emulateMedia({ reducedMotion: "no-preference", forcedColors: "none" });
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("fixture");
    const editor = page.getByRole("textbox", { name: "Message", exact: true });
    await editor.fill("Show activity");
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
    await editor.press("Enter");
    const sweep = page.locator(".activity-sweep");
    await expect(sweep.locator(".lucide-clock")).toBeVisible();
    await expect(sweep).toHaveCSS("animation-duration", "2.2s");
    await expect(sweep).toHaveCSS("animation-timing-function", "steps(30)");
    await expect(sweep.locator(".lucide-brain")).toBeVisible();
    await expect(sweep).toHaveAttribute("aria-hidden", "true");
    await expect(sweep).toHaveCSS("animation-play-state", "running");
    await expect(sweep.locator(".activity-counter")).toHaveCSS(
      "animation-name",
      "activity-counter",
    );
    await expect
      .poll(() => sweep.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41))
      .toBeGreaterThan(0);
    const positions = await page
      .locator(".activity-status svg")
      .evaluateAll((icons) => icons.map((icon) => icon.getBoundingClientRect().x));
    expect(positions).toHaveLength(2);
    expect(positions[0]).toBeCloseTo(positions[1], 1);
    const tool = page.locator(".live-label");
    await expect(tool).toHaveCSS("animation-duration", "2.2s");
    await expect(sweep).toHaveCount(0);
    await expect(page.locator(".activity-status svg")).toHaveCSS("animation-name", "none");
    await page.emulateMedia({ forcedColors: "active" });
    await expect(tool).toHaveCSS("animation-name", "none");
    await expect(page.getByRole("button", { name: /Worked for/ })).toBeVisible();
    await expect(page.locator(".live-label,.activity-sweep")).toHaveCount(0);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("model discovery, stale results, recovery and pinned resume", async ({ page, context }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-models-"));
  installProviders(home);
  const path = `${home}:${process.env.PATH}`;
  const mode = (value: string) => writeFileSync(join(home, "mode"), value);
  let server = await launch(home, path);
  try {
    await page.goto(server.url);
    const client = page.getByRole("combobox", { name: "Client", exact: true });
    const model = page.getByRole("combobox", { name: "Model", exact: true });
    const message = page.getByLabel("Message", { exact: true });
    const send = page.getByRole("button", { name: "Send", exact: true });
    const retry = page.getByRole("button", { name: "Retry", exact: true });
    await message.fill("Keep this prompt");
    await model.selectOption("local");
    mode("slow");
    const late = page.waitForResponse(
      (r) => r.url().includes("/models?") && r.url().includes("codex"),
    );
    await client.selectOption("codex");
    await expect(send).toBeDisabled();
    await client.selectOption("claude");
    await expect(page.getByText(/Model reset/)).toBeVisible();
    await late;
    await expect(model).not.toContainText("GPT");
    mode("ok");
    await client.selectOption("codex");
    await model.selectOption("gpt-codex");
    await model.press("Enter");
    await expect(message).toHaveValue("Keep this prompt");
    mode("fail");
    await client.selectOption("claude");
    await expect(page.getByRole("alert")).toContainText("load models");
    mode("empty");
    await retry.click();
    await expect(page.getByRole("alert")).toContainText("No models");
    mode("ok");
    await retry.click();
    await expect(client).toBeFocused();
    await model.selectOption("opus");
    const other = await context.newPage();
    await other.goto(new URL(server.url).origin);
    await other.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    await other.close();
    await expect(client).toHaveValue("claude");
    await expect(model).toHaveValue("opus");
    mode("missing");
    await send.click();
    await expect(page.getByRole("alert")).toContainText("Model unavailable");
    await expect(message).toHaveValue("Keep this prompt");
    await expect(model).toBeFocused();
    await page.reload();
    await expect(page.getByRole("alert")).toContainText("Selected model unavailable");
    await expect(model).toHaveValue("opus");
    await expect(client).toHaveValue("claude");
    await expect(message).toHaveValue("Keep this prompt");
    await expect(send).toBeDisabled();
    await expect(page.getByText("Your threads will appear here.")).toBeVisible();
    mode("ok");
    await retry.click();
    await expect(model).toHaveValue("opus");
    await send.click();
    await expect(page.locator(".assistant")).toContainText("Started opus");
    // The reply can render before the provider has finished and saved the turn.
    await expect(send).toBeVisible();
    const thread = page.url();
    await server.stop();
    server = await launch(home, path);
    const fresh = await context.newPage();
    await openSession(fresh, server.url);
    await fresh.goto(thread);
    await expect(fresh.locator(".assistant")).toContainText("Started opus");
    await fresh.getByRole("textbox", { name: "Message", exact: true }).fill("Continue");
    await fresh.getByRole("button", { name: "Send", exact: true }).click();
    await expect(fresh.locator(".assistant").last()).toContainText("Resumed claude-opus-4-5");
    await expect(fresh.locator(".user")).toHaveCount(2);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("cancel, send with the default and reopen a task with an independent client", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-default-"));
  installProviders(home);
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    await page.setViewportSize({ width: 390, height: 844 });
    const client = page.getByRole("combobox", { name: "Client", exact: true });
    const message = page.getByLabel("Message", { exact: true });
    await client.selectOption("claude");
    const model = page.getByRole("combobox", { name: "Model", exact: true });
    await model.selectOption("opus");
    await message.fill("Cancel this");
    await page.getByRole("button", { name: "Cancel draft" }).click();
    await expect(message).toBeFocused();
    await expect(message).toHaveValue("");
    await page.reload();
    await expect(model).toHaveValue("");
    await client.selectOption("codex");
    await expect(page.getByText("Default · GPT-5.2")).toBeVisible();
    await message.fill("Use default");
    await message.press("Enter");
    await expect(page.locator(".assistant")).toContainText("Example response");
    await expect(page.locator("footer")).toContainText("Codex · gpt-5.2");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByText("Add thread to this task").click();
    await expect(client).toHaveValue("codex");
    await client.selectOption("claude");
    await page.getByLabel("Message", { exact: true }).fill("Sibling");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".assistant")).toContainText("Started sonnet");
    await page.getByText("Add thread to this task").click();
    await expect(client).toHaveValue("codex");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("automatic titles run alongside the first turn and respect edits across restart", async ({
  page,
  context,
}, info) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-titles-"));
  installProviders(home);
  const path = `${home}:${process.env.PATH}`;
  let server = await launch(home, path);
  const mode = (value: string) => writeFileSync(join(home, "mode"), value);
  try {
    await page.goto(server.url);
    const task = page.getByPlaceholder("New task · Name automatically");
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(task).toBeVisible();
    await expect(task).toHaveAccessibleName("Task");
    await expect(page.locator("section form .task-input")).toHaveCount(0);
    await expect(page.locator(".task-input + form textarea")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("combobox", { name: "Repositories" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(task).toBeFocused();
    await task.press("Enter");
    await expect(task).toBeFocused();
    const actions = await page.locator("footer button").evaluateAll((buttons) =>
      buttons.map((b) => {
        const rect = b.getBoundingClientRect();
        return rect.top + rect.height / 2;
      }),
    );
    expect(actions[0]).toEqual(actions[1]);
    await task.fill("   ");
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    const message = page.getByLabel("Message", { exact: true });
    const text = "Prevent duplicate orders when Pay is clicked twice";
    await message.fill(text);
    mode("hold");
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
    await message.press("Enter");
    await expect(page.locator(".assistant")).toContainText("Example response");
    await expect(page.locator("header .truncate")).toHaveText(text);
    await expect(page.locator("header .task-badge")).toHaveAttribute("data-label", "…");
    await page.getByText("Thread actions…").click();
    await page.getByText("Rename thread", { exact: true }).click();
    const title = page.getByLabel("Title", { exact: true });
    await title.fill("Double clicks");
    await title.press("Enter");
    await expect(page.locator("header .truncate")).toHaveText("Double clicks");
    mode("ok");
    await expect(page.locator(".task-name")).toContainText("Guard Pay clicks");
    await expect(page.locator(".task-name")).not.toContainText("when Pay");
    await page.getByText("Add thread to this task").click();
    await page.getByLabel("Message", { exact: true }).fill("Write a retry test");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator("header .truncate")).toHaveText("Test payment retries");
    const url = page.url();
    await server.stop();
    server = await launch(home, path);
    const fresh = await context.newPage();
    await openSession(fresh, server.url);
    await fresh.goto(url);
    await expect(fresh.locator("header .truncate")).toHaveText("Test payment retries");
    await expect(fresh.locator(".task-name")).toHaveText("Guard Pay clicks");
    const badges = fresh.locator("nav .identified-thread .task-badge");
    await expect(badges).toHaveCount(2);
    for (const badge of await badges.all()) {
      await expect(badge).toHaveAttribute("data-label", "GC");
      expect(
        await badge.evaluate(
          (node) =>
            node.getBoundingClientRect().left -
            (node.previousElementSibling?.getBoundingClientRect().right ?? 0),
        ),
      ).toBeCloseTo(6, 0);
      await expect(badge).toHaveAttribute(
        "data-color",
        (await fresh.locator("header .task-badge").getAttribute("data-color")) ?? "",
      );
    }
    await expect(fresh.locator("nav")).toContainText("Double clicks");
    await expect(fresh.locator(".user")).toHaveText(["Write a retry test"]);
    const requests = readFileSync(join(home, "titles"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(requests).toHaveLength(2);
    expect(requests[0]).not.toContain('"task"');
    expect(requests[1]).not.toContain('"task"');
    await fresh.screenshot({ path: info.outputPath("titles-light.png") });
    await fresh.getByRole("button", { name: "Toggle theme" }).click();
    await fresh.screenshot({ path: info.outputPath("titles-dark.png") });
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a malformed naming result keeps an editable excerpt and never retries the turn", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-fallback-"));
  installProviders(home);
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.locator(".empty h1")).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 375, height: 667 });
    await expect(page.locator(".empty h1")).toBeInViewport({ ratio: 1 });
    const task = page.getByPlaceholder("New task · Name automatically");
    await expect(task).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".task-input + form")).toBeInViewport({ ratio: 1 });
    await task.fill("  Checkout  ");
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("claude");
    await expect(task).toHaveValue("  Checkout  ");
    writeFileSync(join(home, "mode"), "invalid");
    const message = page.getByLabel("Message", { exact: true });
    await message.fill(
      "Test checkout edge cases for duplicate payments when the mobile connection is slow",
    );
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
    await message.press("Enter");
    await expect(page.locator(".assistant")).toContainText("Started");
    await expect.poll(() => existsSync(join(home, "titles"))).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(".task-name")).toContainText("Task · Checkout");
    await expect(page.locator("header .truncate")).toHaveText(/^Test checkout.*…$/);
    await page.getByText("Thread actions…").click();
    await page.getByText("Rename thread", { exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill("Network retries");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator("header .truncate")).toHaveText("Network retries");
    await page.reload();
    await expect(page.locator(".user")).toHaveCount(1);
    await expect(page.locator("header .truncate")).toHaveText("Network retries");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a reply arriving during the first history request survives a stale response", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-history-"));
  installProviders(home);
  writeFileSync(join(home, "mode"), "queue");
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await openSession(page, server.url);
    const snapshot = Promise.withResolvers<() => Promise<void>>();
    await page.route(
      "**/api/history?*",
      async (route) => {
        const response = await route.fetch();
        snapshot.resolve(() => route.fulfill({ response }));
      },
      { times: 1 },
    );
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    await page.getByLabel("Message", { exact: true }).fill("Review payment flow");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    // Let the turn finish while the initial, user-only snapshot is still in flight.
    const deliverStaleSnapshot = await snapshot.promise;
    writeFileSync(join(home, "mode"), "ok");
    await expect(page.locator(".assistant")).toContainText("Example response");
    await deliverStaleSnapshot();
    await expect(page.locator(".user")).toHaveText("Review payment flow");
    await expect(page.locator(".assistant")).toContainText("Example response");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("two pending names claim distinct suffixes once and retain them after restart", async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const home = mkdtempSync(join(tmpdir(), "spindle-collision-"));
  installProviders(home);
  const path = `${home}:${process.env.PATH}`;
  let server = await launch(home, path);
  try {
    await page.goto(server.url);
    const origin = new URL(server.url).origin;
    const tabs = [page, await context.newPage(), await context.newPage()];
    writeFileSync(join(home, "mode"), "hold");
    for (const [i, tab] of tabs.entries()) {
      if (i) await tab.goto(origin);
      else await tab.getByLabel("Task", { exact: true }).fill("Guard Pay Clicks");
      await tab.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
      await tab.getByLabel("Message", { exact: true }).fill(`Investigate payment flow ${i}`);
      await tab.getByRole("button", { name: "Send", exact: true }).click();
      await expect(tab.locator(".user")).toHaveText(`Investigate payment flow ${i}`);
      await expect(tab.locator(".assistant")).toContainText("Example response", { timeout: 15000 });
    }
    writeFileSync(join(home, "mode"), "ok");
    for (const tab of tabs)
      await expect(tab.locator("header .truncate")).toHaveText("Guard Pay clicks");
    const names = await Promise.all(tabs.map((tab) => tab.locator(".task-name").innerText()));
    expect(names[0]).toBe("Task · Guard Pay Clicks");
    expect(names.slice(1).sort()).toEqual([
      "Task · Guard Pay clicks (2)",
      "Task · Guard Pay clicks (3)",
    ]);
    const urls = tabs.map((tab) => tab.url());
    await server.stop();
    server = await launch(home, path);
    const fresh = await context.newPage();
    await openSession(fresh, server.url);
    for (const [i, url] of urls.entries()) {
      await fresh.goto(url);
      await expect(fresh.locator(".task-name")).toHaveText(names[i]);
      await expect(fresh.locator(".user")).toHaveText([`Investigate payment flow ${i}`]);
    }
    await fresh.getByText("Add thread to this task").click();
    await fresh.getByLabel("Message", { exact: true }).fill("Write a retry test");
    await fresh.getByRole("button", { name: "Send", exact: true }).click();
    await expect(fresh.locator(".user")).toHaveText(["Write a retry test"]);
    await expect(fresh.locator(".assistant")).toContainText("Example response");
    const taskName = names[2].replace("Task · ", "");
    const group = fresh.locator("nav").getByRole("link", { name: taskName, exact: true });
    await expect(group).toHaveCount(1);
    const suffix = group.locator("span span:last-child");
    await expect(suffix).toHaveText(taskName.slice(-3));
    await expect(suffix).toBeInViewport({ ratio: 1 });
    expect(await suffix.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("choose a task by ID, refresh stale choices and submit a sibling once", async ({
  page,
  context,
}, info) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-picker-"));
  const server = await launch(home);
  const task = page.getByRole("combobox", { name: "Task", exact: true });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const message = page.getByLabel("Message", { exact: true });
  const fresh = page.getByRole("link", { name: "New thread" });
  try {
    await page.goto(server.url);
    await task.fill("  Checkout receipts ");
    await message.fill("Check emails");
    await button("Send").click();
    await expect(page.locator(".assistant")).toBeVisible();
    const first = page.url();
    await button("Thread actions…").click();
    await button("Settle thread…").click();
    await button("Settle thread").click();
    await expect(button("Reopen thread")).toBeVisible();
    await fresh.click();
    await task.fill("Checkout analytics");
    await message.fill("Add telemetry");
    await button("Send").click();
    await expect(page.locator(".assistant")).toBeVisible();
    await fresh.click();
    await message.fill("Retry checkout");
    await task.click();
    await expect(page.locator(".task-group")).toHaveText(["Unsettled", "Settled"]);
    await expect(page.locator(".task-list .task-badge")).toHaveCount(2);
    await page.emulateMedia({ forcedColors: "active" });
    await expect(page.locator(".task-list .task-badge").first()).toHaveCSS("visibility", "visible");
    await page.emulateMedia({ forcedColors: "none" });
    await page.setViewportSize({ width: 375, height: 667 });
    await task.fill("check");
    await expect(button("Send")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("listbox", { name: "Tasks" })).toBeInViewport({ ratio: 1 });
    expect(await button("Clear").evaluate((el) => el.clientHeight)).toBeLessThan(40);
    const resizeText = (size: string) =>
      page.locator("main *").evaluateAll((elements, fontSize) => {
        for (const el of elements) if (el instanceof HTMLElement) el.style.fontSize = fontSize;
      }, size);
    await resizeText("18px");
    await expect(page.getByRole("listbox", { name: "Tasks" })).toBeInViewport({ ratio: 1 });
    await task.press("ArrowUp");
    await task.press("Escape");
    await task.press("ArrowDown");
    await expect(page.getByRole("listbox").getByRole("option").first()).toBeInViewport();
    await resizeText("");
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole("option", { name: /Create new task/ })).toBeVisible();
    await page.screenshot({ path: info.outputPath("task-options.png") });
    await task.fill(" CHECKOUT RECEIPTS ");
    await expect(button("Send")).toBeDisabled();
    await expect(page.locator(".task-group")).toHaveText(["Settled"]);
    await task.press("ArrowDown");
    await expect(task).toHaveAttribute("aria-activedescendant", /^task-/);
    await task.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Reopen task" })).toBeVisible();
    await expect(page.locator("#task-intent .task-badge")).toHaveAttribute("data-label", "CR");
    await button("Clear").click();
    await task.fill("Fix checkout");
    await task.press("Escape");
    await expect(page.locator("#task-intent")).toContainText("New task");
    await task.fill("receipts");
    await page.getByRole("option", { name: /Checkout receipts/ }).click();
    await page.reload();
    await expect(page.locator("#task-intent")).toContainText("Reopen task");
    const other = await context.newPage();
    await other.goto(first);
    await other.getByRole("button", { name: "Reopen thread", exact: true }).click();
    await expect(page.locator("#task-intent")).toContainText("Task changed");
    await expect(button("Send")).toBeDisabled();
    await expect(message).toHaveValue("Retry checkout");
    await task.click();
    await page.getByRole("option", { name: /Checkout receipts/ }).click();
    await expect(page.locator("#task-intent")).toContainText("Add to task");
    for (const name of ["Thread actions…", "Settle thread…", "Settle thread"])
      await other.getByRole("button", { name, exact: true }).click();
    await expect(page.locator("#task-intent")).toContainText("Task changed");
    await task.click();
    await page.getByRole("option", { name: /Checkout receipts/ }).click();
    await expect(page.locator("#task-intent")).toContainText("Reopen task");
    await expect(other.getByRole("button", { name: "Reopen thread" })).toBeVisible();
    await page.route("**/api/send", async (route) => {
      const responses = await Promise.all([route.fetch(), route.fetch()]);
      expect(await responses[0].json()).toEqual(await responses[1].json());
      await route.fulfill({ response: responses[0] });
    });
    await button("Send").click();
    await expect(page.locator(".user")).toHaveText(["Retry checkout"]);
    await expect(page.locator(".assistant")).toHaveCount(1);
    await expect(page.locator("aside")).toContainText("Task · 2 threads");
    await expect(page.locator("aside .task-name")).toHaveText("Checkout receipts");
    await expect(other.getByRole("button", { name: "Reopen thread" })).toBeVisible();
    await expect(other.locator(".user")).toHaveText(["Check emails"]);
    await other.close();
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("retry failed task discovery before creating a name on a narrow screen", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-lookup-"));
  const server = await launch(home);
  try {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.route("**/api/list", (route) => route.abort());
    await page.goto(server.url);
    const task = page.getByPlaceholder("New task · Name automatically");
    await task.fill("Fix checkout");
    await expect(task).toHaveAttribute("aria-expanded", "false");
    const message = page.getByLabel("Message", { exact: true });
    await message.fill("Keep my message");
    const send = page.getByRole("button", { name: "Send", exact: true });
    await expect(send).toBeDisabled();
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry tasks" })).toBeVisible();
    await page.unroute("**/api/list");
    await page.getByRole("button", { name: "Retry tasks" }).click();
    await expect(page.getByRole("option", { name: /Create new task/ })).toBeInViewport();
    await task.press("ArrowDown");
    await task.press("Enter");
    await expect(message).toHaveValue("Keep my message");
    await send.click();
    await expect(page.locator(".task-name")).toContainText("Fix checkout");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("local repositories gate the first turn and recover in the same sibling", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  const home = mkdtempSync(join(tmpdir(), "sp-n4-"));
  const { execFileSync } = await import("node:child_process");
  const git = (...args: string[]) => execFileSync("git", args, { cwd: home, stdio: "ignore" });
  git("init", "-b", "main", "seed");
  git(
    "-C",
    "seed",
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.test",
    "commit",
    "--allow-empty",
    "-m",
    "Initial",
  );
  for (const repo of ["acme/api", "acme/web", "orbit/web"])
    git("clone", "--bare", "seed", `repositories/${repo}.git`);
  installProviders(home);
  const path = `${home}:${process.env.PATH}`;
  let server = await launch(home, path);
  const message = page.getByLabel("Message", { exact: true });
  const pick = page.getByRole("combobox", { name: "Repositories" });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const turns = () =>
    readFileSync(join(home, "worktrees"), "utf8")
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
  const workspace = () =>
    join(home, "w", page.url().split("/").at(-1)?.replaceAll("-", "").slice(0, 20) ?? "");
  try {
    await page.goto(server.url);
    await expect(page.locator("form #draft-repos")).toHaveCount(0);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    await message.fill("Plan the checkout fix");
    await page.route("**/api/localRepositories*", (route) => route.abort(), { times: 1 });
    await pick.click();
    await button("Retry search").click();
    await expect(page.locator("#repositories").getByRole("option")).toHaveCount(3);
    await pick.fill("missing");
    await expect(page.getByText(/No matching local/)).toBeVisible();
    await pick.fill("orbit");
    await page.locator("#repositories").getByRole("option", { name: "orbit/web" }).click();
    await button("Cancel draft").click();
    await expect(button("Remove orbit/web")).toHaveCount(0);
    await message.fill("Plan the checkout fix");
    await button("Send").click();
    await expect(page.locator(".assistant")).toBeVisible({ timeout: 15000 });
    expect(turns()).toEqual([[]]);
    const sibling = workspace();
    await page.getByText("Add repository").click();
    await page.getByLabel("Repository", { exact: true }).fill("acme/api");
    await button("Furnish checkout").click();
    await expect(page.locator(".checkout")).toHaveCount(1);
    const note = join(sibling, "acme--api", "notes.txt");
    writeFileSync(note, "untouched");
    for (const retry of [true, false]) {
      git("--git-dir=repositories/acme/web.git", "symbolic-ref", "HEAD", "refs/heads/missing");
      await page.getByText("Add thread to this task").click();
      await message.fill("Trace checkout totals");
      await pick.click();
      await expect(page.locator("#repositories").getByRole("option")).toHaveCount(3);
      await pick.fill("ACME");
      await page.locator("#repositories").getByRole("option", { name: "acme/api" }).click();
      await page.locator("#repositories").getByRole("option", { name: "acme/web" }).click();
      await expect(
        page.locator("#repositories").getByRole("option", { selected: true }),
      ).toHaveCount(2);
      await pick.press("Escape");
      await pick.press("Shift+Tab");
      await expect(button("Remove acme/web")).toBeFocused();
      await button("Remove acme/web").press("Enter");
      await pick.fill("web");
      await pick.press("ArrowDown");
      await pick.press("Enter");
      await pick.press("Enter");
      await expect(button("Remove acme/web")).toHaveCount(1);
      await page.setViewportSize({ width: 390, height: 760 });
      await expect(page.locator("#repositories")).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: info.outputPath("n4-picker.png") });
      await pick.press("Escape");
      await expect(page.locator('label[for="draft-repos"]')).toContainText("2 selected");
      await expect(message).toHaveValue("Trace checkout totals");
      if (retry) {
        await page.route(
          "**/api/send*",
          async (route) => {
            await route.fetch();
            await route.abort();
          },
          { times: 1 },
        );
        await button("Send").click();
        await expect(page.getByText(/Could not send message/)).toBeVisible();
        await page.reload();
        await expect(button("Remove acme/web")).toBeVisible();
      }
      await button("Send").click();
      await expect(button("Retry checkout")).toBeVisible();
      await expect(button("Retry checkout")).toBeFocused();
      const url = page.url();
      const retained = join(workspace(), "acme--api", "keep.txt");
      writeFileSync(retained, "keep");
      await page.screenshot({ path: info.outputPath("n4-failure.png") });
      expect(turns()).toHaveLength(retry ? 1 : 2);
      if (retry) {
        await server.stop();
        server = await launch(home, path);
        await openSession(page, server.url);
        await page.goto(url);
        await expect(button("Retry checkout")).toBeVisible();
        git("--git-dir=repositories/acme/web.git", "symbolic-ref", "HEAD", "refs/heads/main");
        await button("Retry checkout").click();
      } else {
        const apiPath = join(workspace(), "acme--api");
        renameSync(join(apiPath, ".git"), join(home, "moved"));
        await button("Remove acme/web and continue").click();
        await expect(page.getByText("Failed · acme/api", { exact: true })).toBeVisible();
        expect(turns()).toHaveLength(2);
        await button("Remove acme/api and continue").click();
        await expect(
          page.getByRole("alert").filter({ hasText: "Files still occupy" }),
        ).toBeVisible();
        expect(turns()).toHaveLength(2);
        renameSync(join(home, "moved"), join(apiPath, ".git"));
        await button("Retry checkout").click();
      }
      await expect(page.locator(".assistant")).toBeVisible({ timeout: 15000 });
      await page.setViewportSize({ width: 1280, height: 850 });
      expect(page.url()).toBe(url);
      await expect(page.locator(".user")).toHaveCount(1);
      await expect(page.locator(".checkout strong")).toHaveText(
        retry ? ["acme/api", "acme/web"] : ["acme/api"],
      );
      expect(readFileSync(note, "utf8")).toBe("untouched");
      expect(readFileSync(retained, "utf8")).toBe("keep");
    }
    expect(turns()).toEqual([[], ["acme--api", "acme--web"], ["acme--api"]]);
  } finally {
    await server.stop();
    rmSync(home, { force: true, recursive: true });
  }
});

test("GitHub repositories wait for send, recover downloads and recheck sibling access", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  const home = mkdtempSync(join(tmpdir(), "sp-n5-"));
  const { execFileSync } = await import("node:child_process");
  const git = (...args: string[]) => execFileSync("git", args, { cwd: home, encoding: "utf8" });
  git("init", "-b", "main", "seed");
  git(
    "-C",
    "seed",
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.test",
    "commit",
    "--allow-empty",
    "-m",
    "Initial",
  );
  git("clone", "--bare", "seed", "repositories/team/checkout.git");
  git("clone", "--bare", "seed", "private.git");
  const refs = () => git("--git-dir=private.git", "show-ref");
  const original = refs();
  installProviders(home);
  const phase = (value: string) => writeFileSync(join(home, "network"), value);
  phase("interrupt");
  writeFileSync(
    join(home, "gh"),
    `#!/bin/sh
root=$(dirname "$0")
echo "$*" >> "$root/calls"
phase=$(cat "$root/network")
case "$1 $2" in
 "api graphql")
  [ "$phase" != offline ] || exit 1
  case "$*" in
   *owner=team*) echo Team/Checkout ;;
   *owner=orbit*) printf 'Orbit/Checkout\\norbit/private\\noutside/secret\\n' ;;
   *) exit 1 ;;
  esac ;;
 "api repos/orbit/checkout") echo Orbit/Checkout ;;
 "api repos/orbit/private") exit 1 ;;
 "repo clone")
  [ "$3" = orbit/checkout ] || exit 1
  if [ "$phase" = interrupt ]; then mkdir "$4"; exit 1; fi
  git clone --bare "$root/private.git" "$4" ;;
 *) exit 1 ;;
esac
`,
    { mode: 0o700 },
  );
  const server = await launch(home, `${home}:${process.env.PATH}`, "team,orbit");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByRole("combobox", { name, exact: true });
  const pick = page.locator("#draft-repos");
  const message = page.getByLabel("Message", { exact: true });
  const calls = () => readFileSync(join(home, "calls"), "utf8");
  const turns = () =>
    readFileSync(join(home, "worktrees"), "utf8")
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
  async function selectPair() {
    await pick.fill("checkout");
    const options = page.locator("#repositories").getByRole("option");
    await expect(options).toHaveCount(2);
    await expect(options.first()).toContainText("Local");
    await expect(options.last()).toContainText("GitHub · Will clone");
    for (let i = 0; i < 2; i++) {
      await pick.press("ArrowDown");
      await pick.press("Enter");
    }
    await expect(page.locator(".repo-chips")).toContainText("GitHub · Will clone");
    await page.screenshot({ path: info.outputPath("mixed.png") });
    await pick.press("Escape");
  }
  try {
    await page.goto(server.url);
    await selectPair();
    await button("Cancel draft").click();
    expect(calls()).not.toContain("repo clone");
    await field("Client").selectOption("codex");
    await field("Model").selectOption("gpt-codex");
    await field("Task").fill("Refund routing");
    await message.fill("Trace refunds");
    await selectPair();
    await button("Send").click();
    await expect(button("Retry checkout")).toBeVisible();
    await expect(page.locator(".failure")).toContainText("Download failed");
    expect(existsSync(join(home, "worktrees"))).toBe(false);
    expect(existsSync(join(home, "repositories/orbit/checkout.git"))).toBe(false);
    phase("ok");
    await button("Retry checkout").click();
    await expect(page.locator(".assistant")).toBeVisible();
    expect(turns()).toEqual([["orbit--checkout", "team--checkout"]]);
    await expect(page.locator(".checkout")).toHaveCount(2);
    await button("Thread actions…").click();
    await button("Settle thread…").click();
    await button("Settle thread").click();
    await expect(button("Reopen thread")).toBeVisible();
    await page.getByRole("link", { name: "New thread" }).click();
    await field("Task").fill("Refund routing");
    await page.getByRole("option", { name: /Refund routing/ }).click();
    await message.fill("Check private access");
    phase("offline");
    await pick.click();
    await expect(button("Retry GitHub search")).toBeVisible();
    await page.getByRole("option", { name: /team\/checkout/ }).click();
    phase("ok");
    await button("Retry GitHub search").click();
    await page.getByRole("option", { name: /orbit\/private/ }).click();
    await button("Send").click();
    await expect(button("Remove orbit/private and continue")).toBeVisible();
    expect(turns()).toHaveLength(1);
    await expect(page.locator(".failure")).toContainText("Couldn’t verify GitHub access");
    await button("Remove orbit/private and continue").click();
    await expect(page.locator(".assistant")).toBeVisible();
    expect(turns()).toEqual([["orbit--checkout", "team--checkout"], ["team--checkout"]]);
    expect(calls()).toContain("api repos/orbit/private");
    expect(calls()).not.toMatch(/owner=outside|repo clone orbit\/private|push/);
    expect(calls().match(/repo clone orbit\/checkout/g)).toHaveLength(2);
    expect(refs()).toBe(original);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("reorder queued follow-ups and deliver one prompt across reconnects", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-queue-"));
  installProviders(home);
  writeFileSync(join(home, "mode"), "queue");
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    await message.fill("Check the CSV export");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".user")).toHaveCount(1);
    await page.locator("input[type=file]").setInputFiles({
      name: "sample.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("total,12"),
    });
    await expect(page.locator("form .attachment small")).toContainText("Ready");
    await message.fill("Keep the file with this message");
    await message.press("Enter");
    await expect(message).toHaveValue("Keep the file with this message");
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Remove sample.csv" }).click();
    const rows = page.locator(".queued-text");
    for (const [i, text] of ["Fix the export", "Update docs", "Add a test"].entries()) {
      await message.fill(text);
      await expect(page.getByRole("button", { name: "Queue for next turn" })).toBeEnabled();
      await message.press("Enter");
      await expect(rows).toHaveCount(i + 1);
    }
    const edit = page.getByRole("button", { name: "Edit message 3" });
    // The row appears before the queue write finishes and restores composer focus.
    await expect(edit).toBeEnabled();
    await edit.press("Enter");
    const field = page.getByLabel("Edit queued message");
    await field.fill("Test a missing newline");
    await field.press("Enter");
    await expect(edit).toBeFocused();
    const grips = page.locator(".grip");
    await grips.last().dragTo(grips.first(), { targetPosition: { x: 8, y: 4 } });
    await expect(rows).toHaveText(["Test a missing newline", "Fix the export", "Update docs"]);
    await page.getByRole("button", { name: "Remove message 3" }).click();
    await expect(rows).toHaveCount(2);
    await page.reload();
    await expect(rows).toHaveText(["Test a missing newline", "Fix the export"]);
    await page.route("**/api/replaceQueue*", (route) => route.abort(), { times: 1 });
    await message.fill("Keep this draft");
    await message.press("Enter");
    await expect(page.getByText(/Check the queue before retrying/)).toBeVisible();
    writeFileSync(join(home, "mode"), "ok");
    await expect(page.locator(".assistant")).toHaveCount(2);
    await expect(page.getByText(/Check the queue before retrying/)).toHaveCount(0);
    await expect(message).toHaveValue("Keep this draft");
    await page.reload();
    await expect(page.locator(".user")).toHaveText([
      "Check the CSV export",
      "Test a missing newline\n\nFix the export",
    ]);
    await expect(rows).toHaveCount(0);
    const calls = readFileSync(join(home, "prompts"), "utf8").trim().split("\n");
    expect(calls).toHaveLength(2);
    expect(JSON.parse(calls[1])[0].text).toBe("Test a missing newline\n\nFix the export");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
test("interruption holds queued work until explicit recovery", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-paused-"));
  installProviders(home);
  const mode = (value: string) => writeFileSync(join(home, "mode"), value);
  mode("queue");
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    await message.fill("Investigate the export");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".user")).toHaveCount(1);
    await message.fill("Fix the export");
    await page.getByRole("button", { name: "Queue for next turn" }).click();
    await expect(page.locator(".queued-text")).toHaveText("Fix the export");
    mode("interrupt");
    const resume = page.getByRole("button", { name: "Send queued messages" });
    await expect(resume).toBeVisible();
    await page.reload();
    await expect(resume).toBeEnabled();
    const calls = () => readFileSync(join(home, "prompts"), "utf8").trim().split("\n");
    expect(calls()).toHaveLength(1);
    mode("ok");
    await resume.click();
    await expect(page.locator(".assistant")).toHaveCount(1);
    await expect(page.locator(".user")).toHaveText(["Investigate the export", "Fix the export"]);
    expect(calls()).toHaveLength(2);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("parallel work limits are server-wide, validated and independent of queued messages", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-slots-"));
  const server = await launch(home);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const slots = page.getByLabel("Simulated slots");
  try {
    await page.goto(server.url);
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await button("Settings").click();
    await button("Parallel work").click();
    await expect(slots).toHaveValue("20");
    await expect(page.getByLabel("Codex slots")).toHaveValue("20");
    await expect(page.getByLabel("Claude Code slots")).toHaveValue("20");
    const policy = page.getByLabel("Create sibling threads");
    const timeout = page.getByLabel("Question timeout (minutes)");
    await policy.selectOption("Never");
    await timeout.fill("0.5");
    await expect(button("Save changes")).toBeDisabled();
    await timeout.fill("7");
    await slots.fill("0");
    await expect(button("Save changes")).toBeDisabled();
    await slots.fill("1");
    await button("Save changes").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    for (const title of ["Invoice audit", "Tax rounding"]) {
      await page.getByLabel("Message", { exact: true }).fill(title);
      await button("Send").click();
      await expect(page.locator(".user")).toHaveText(title);
      if (title === "Invoice audit")
        await page.getByText("New thread", { exact: true }).first().click();
    }
    await expect(page.getByText(/Waiting for a Simulated slot/)).toBeVisible();
    await page.getByLabel("Message", { exact: true }).fill("Check totals");
    await button("Queue for next turn").click();
    await expect(page.locator(".queued-text")).toHaveText("Check totals");
    await button("Settings").click();
    await button("Parallel work").click();
    await expect(slots).toHaveValue("1");
    await expect(policy).toHaveValue("Never");
    await expect(timeout).toHaveValue("7");
    await button("Reset section").click();
    await expect(slots).toHaveValue("20");
    await button("Save changes").click();
    await expect(page.getByRole("combobox", { name: "Sibling threads", exact: true })).toHaveValue(
      "Never",
    );
    await expect(page.getByText(/Waiting for a Simulated slot/)).toHaveCount(0);
    await expect(page.locator(".user")).toHaveText(["Tax rounding", "Check totals"], {
      timeout: 12000,
    });
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("thread commands initialize, refresh while idle, recover and send with attachments", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-commands-"));
  installProviders(home);
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    const client = page.getByRole("combobox", { name: "Client", exact: true });
    const editor = page.getByLabel("Message", { exact: true });
    const menu = page.locator(".command-menu");
    await client.selectOption("claude");
    await editor.fill("Fix tax rounding");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText(/Started sonnet/)).toBeVisible();
    const first = page.url();
    await editor.fill("/");
    await expect(menu.getByRole("option")).toHaveCount(2);
    await editor.press("ArrowDown");
    await editor.press("Enter");
    await expect(editor).toHaveValue("/security-review ");
    await editor.fill("/rev");
    await page.getByText("New thread", { exact: true }).first().click();
    await client.selectOption("codex");
    writeFileSync(join(home, "mode"), "skills-watch");
    await editor.fill("Audit invoices");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Example response")).toBeVisible();
    await page.locator("input[type=file]").setInputFiles({
      name: "invoice.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("total,12"),
    });
    await editor.fill("/");
    await expect(menu).toContainText("/csv-audit");
    await page.setViewportSize({ width: 390, height: 690 });
    await page
      .getByRole("button", { name: "Remove invoice.csv" })
      .click({ trial: true, timeout: 2000 });
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(menu).not.toContainText("/review");
    writeFileSync(join(home, "mode"), "skills-fail");
    await expect(menu).toContainText("Couldn’t refresh");
    await expect(menu).not.toContainText("/csv-audit");
    await expect(editor).toHaveValue("/");
    await expect(page.locator("form .attachment")).toContainText("Ready");
    writeFileSync(join(home, "mode"), "skills-next");
    await menu.getByText("Retry").click();
    await expect(menu).toContainText("/refund-check");
    await editor.fill("/unknown");
    await expect(menu).toContainText("No matches");
    await editor.press("Escape");
    await expect(menu).toBeHidden();
    await editor.fill("/ref");
    await expect(menu.getByRole("option", { name: /refund-check/ })).toBeVisible();
    await editor.press("Enter");
    await expect(editor).toHaveValue("/refund-check ");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".user .attachment")).toContainText("invoice.csv");
    await expect.poll(() => readFileSync(join(home, "prompts"), "utf8")).toContain("$refund-check");
    await expect(page.locator(".assistant")).toHaveCount(2);
    writeFileSync(join(home, "mode"), "queue");
    await editor.fill("Hold this turn");
    await editor.press("Enter");
    await expect(page.getByRole("button", { name: "Queue for next turn" })).toBeVisible();
    await editor.fill("/");
    await menu.getByText("/refund-check").click();
    await editor.press("Enter");
    await expect(page.locator(".queued-text")).toHaveText("/refund-check");
    writeFileSync(join(home, "mode"), "skills-next");
    await expect(page.locator(".assistant")).toHaveCount(4);
    writeFileSync(join(home, "mode"), "skills-exit");
    await editor.fill("/");
    await expect(menu).toContainText("Couldn’t refresh", { timeout: 15000 });
    writeFileSync(join(home, "mode"), "skills-next");
    await menu.getByText("Retry").click();
    await expect(menu).toContainText("/refund-check");
    await page.goto(first);
    await expect(menu).toContainText("/review");
    await expect(menu).not.toContainText("refund-check");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("an interrupted tool holds its ticket and only a verified retry redelivers attachments", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-effects-"));
  installProviders(home);
  const mode = (value: string) => writeFileSync(join(home, "mode"), value);
  mode("uncertain");
  const server = await launch(home, `${home}:${process.env.PATH}`);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    const editor = page.getByLabel("Message", { exact: true });
    await editor.fill("Commit the tax fix");
    await page.locator("input[type=file]").setInputFiles({
      name: "invoice.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("total,12"),
    });
    await expect(page.locator("form .attachment")).toContainText("Ready");
    await button("Send").click();
    await expect(button("Check provider again")).toBeVisible();
    const calls = () => readFileSync(join(home, "prompts"), "utf8").trim().split("\n");
    await page.reload();
    await expect(button("Review retry")).toBeEnabled();
    await button("Review retry").press("Enter");
    await expect(page.locator("#retry-guidance")).toBeFocused();
    await button("Cancel").press("Enter");
    await expect(button("Review retry")).toBeFocused();
    await button("Check provider again").click();
    await expect(button("Review retry")).toBeEnabled();
    expect(calls()).toHaveLength(1);
    mode("ok");
    await button("Review retry").click();
    await button("I verified no effects · Retry").click();
    await expect(page.locator(".assistant")).toContainText("Example response");
    await expect(editor).toBeFocused();
    expect(calls()).toHaveLength(2);
    expect(calls()[1]).toContain("invoice.csv");
    expect(calls()[1]).not.toBe(calls()[0]);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("sibling message links to sender and survives reconnect once", async ({
  page,
  context,
}, info) => {
  const { execFileSync } = await import("node:child_process");
  const home = mkdtempSync("/tmp/sp4g-ui-");
  const server = await launch(home);
  try {
    await page.goto(server.url);
    const send = async (text: string) => {
      const box = page.getByRole("textbox", { name: "Message", exact: true });
      await box.fill(text);
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.locator(".user")).toHaveText(text);
      return page.url().split("/").at(-1) ?? "";
    };
    const sender = await send("Update the checkout API");
    const source = page.url();
    await page.getByText("Add thread to this task").click();
    const recipient = await send("Build the checkout form");
    const tool = join(home, "w", sender.replaceAll("-", "").slice(0, 20), ".spindle/spindle");
    execFileSync(tool, ["thread", "message", recipient, "Use orderId for the confirmation link."]);
    const note = page.locator(".sibling-message");
    const link = note.getByRole("link", { name: "Update the checkout API" });
    await expect(link).toBeVisible();
    await expect(page.locator(".turn-time")).toContainText("Working");
    await page.screenshot({ path: info.outputPath("message.png") });
    await context.setOffline(true);
    await page.goto("about:blank");
    await context.setOffline(false);
    await page.goto(new URL(`/thread/${recipient}`, source).href);
    await expect(note).toHaveCount(1);
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await page.screenshot({ path: info.outputPath("message-dark.png") });
    await link.press("Enter");
    await expect(page).toHaveURL(source);
    await expect(note).toHaveCount(0);
    await page.goBack();
    await expect(page.locator(".turn-time")).toContainText("Worked for", { timeout: 15000 });
    await expect(note).toHaveCount(1);
    await expect(note).toContainText("Use orderId");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

for (const race of ["early", "late", "retry"])
  test(`steering preserves delivery and order · ${race}`, async ({ page }) => {
    const home = mkdtempSync(join(tmpdir(), "spindle-steer-"));
    installProviders(home);
    const mode = (name: string) => {
      // The provider polls this file and treats an empty mode as permission to finish.
      writeFileSync(join(home, "mode.next"), name);
      renameSync(join(home, "mode.next"), join(home, "mode"));
    };
    mode("queue");
    const server = await launch(home, `${home}:${process.env.PATH}`);
    try {
      await page.goto(server.url);
      await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
      const message = page.getByRole("textbox", { name: "Message", exact: true });
      await message.fill("Inspect CSV");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.locator(".user")).toHaveCount(1);
      const rows = page.locator(".queued-text");
      for (const text of ["First", "Last", "Steer me"]) {
        await message.fill(text);
        await expect(page.getByRole("button", { name: "Queue for next turn" })).toBeEnabled();
        await message.press("Enter");
        await expect(message).toHaveValue("");
      }
      await page.getByRole("button", { name: "Move message 3 up" }).click();
      await expect(rows).toHaveText(["First", "Steer me", "Last"]);
      await page.reload();
      await expect(message).toHaveAttribute("placeholder", /Enter again to steer message 2/);
      mode(race === "retry" ? "reject" : race);
      await message.press("Enter");
      if (race === "retry") {
        await expect(page.getByText(/Codex declined/)).toBeVisible();
        await expect(rows).toHaveText(["First", "Steer me", "Last"]);
        await expect(page.getByRole("button", { name: "Steer message 2" })).toBeFocused();
        await message.fill("Unsent draft");
        const older = page.getByRole("button", { name: "Steer message 1" });
        await Promise.all([
          page.waitForResponse((response) => response.url().endsWith("/api/steer")),
          older.click(),
        ]);
        await expect(page.getByText(/Codex declined/)).toBeVisible();
        await expect(older).toBeFocused();
        mode("queue");
        await page.keyboard.press("Enter");
        await expect(rows).toHaveText(["Steer me", "Last"]);
        await expect(message).toHaveValue("Unsent draft");
        await page.getByRole("button", { name: "Steer message 1" }).click();
        await expect(rows).toHaveText(["Last"]);
        await expect(message).toHaveValue("Unsent draft");
        await message.fill("Fast");
        await message.press("Enter");
        await message.press("Enter");
        await expect(page.locator(".user.steer")).toHaveText(["First", "Steer me", "Fast"]);
        mode("ok");
      }
      const batch =
        race === "retry"
          ? "Last"
          : race === "early"
            ? "First\n\nSteer me\n\nLast"
            : "First\n\nLast";
      await expect(page.locator(".user").last()).toHaveText(batch);
      await expect(page.locator(".assistant").last()).toContainText("Example response");
      await page.reload();
      await expect(page.locator(".user.steer")).toHaveCount(
        race === "early" ? 0 : race === "late" ? 1 : 3,
      );
      await expect(rows).toHaveCount(0);
      const lines = (name: string) =>
        readFileSync(join(home, name), "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line));
      expect(lines("prompts").map((x) => x[0].text)).toEqual(["Inspect CSV", batch]);
      expect(lines("steers").map((x) => [x.threadId, x.expectedTurnId, x.input[0].text])).toEqual(
        (race === "retry" ? ["Steer me", "First", "First", "Steer me", "Fast"] : ["Steer me"]).map(
          (text) => ["example", "one", text],
        ),
      );
    } finally {
      await server.stop();
      rmSync(home, { recursive: true, force: true });
    }
  });

test("idle compaction policy is opt-in and reachable by keyboard", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-policy-"));
  const server = await launch(home);
  try {
    await page.goto(server.url);
    const open = async () => {
      await page
        .getByRole("button", { name: /Commands/ })
        .first()
        .click();
      await page.getByRole("combobox", { name: "Search commands" }).fill("Idle context");
      await page.keyboard.press("Enter");
      await expect(page.getByLabel("Idle context compaction")).toBeFocused();
    };
    const field = page.getByLabel("Idle context compaction");
    await open();
    await expect(field).toHaveValue("off");
    await field.selectOption("on");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(field).toHaveCount(0);
    await page.reload();
    await open();
    await expect(field).toHaveValue("on");
    await page.getByRole("button", { name: "Reset section" }).click();
    await expect(field).toHaveValue("off");
    await page.keyboard.press("Escape");
    await open();
    await expect(field).toHaveValue("on");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
test("context usage, automatic compaction, manual failure and continued conversation", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-context-"));
  installProviders(home);
  const mode = (value: string) => writeFileSync(join(home, "mode"), value);
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    const editor = page.getByLabel("Message", { exact: true });
    const usage = page.locator("#inspector .context-usage");
    const submit = async (text: string) => {
      await editor.fill(text);
      await page.getByRole("button", { name: "Send", exact: true }).click();
    };
    await submit("Why is tax off by a cent?");
    await expect(page.locator(".assistant")).toHaveCount(1);
    await expect(usage).toContainText("Usage unavailable");
    await expect(usage.locator("progress")).toHaveCount(0);
    mode("context");
    await submit("Which calculation should we keep?");
    await expect(usage).toContainText("86% used");
    await expect(usage.getByRole("progressbar")).toHaveAttribute("value", "172000");
    mode("automatic");
    await submit("Check refund cases");
    await expect(page.getByText("Context compacted automatically")).toBeVisible();
    await expect(usage).toContainText("24% used");
    mode("compact-fail");
    await editor.fill("/comp");
    await expect(page.getByRole("option", { name: /Compact context/ })).toBeVisible();
    await editor.press("Enter");
    await expect(editor).toHaveValue("/compact ");
    await editor.press("Enter");
    await expect(page.getByText(/Compaction failed/)).toBeVisible();
    await expect(usage).toContainText("24% used");
    mode("ok");
    await editor.fill("Check all items");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.getByText("Context compacted", { exact: true })).toBeVisible();
    await expect(usage).toContainText("12% used");
    await expect(editor).toHaveValue("Check all items");
    await page.reload();
    await expect(usage).toContainText("12% used");
    await expect(page.getByText("Why is tax off by a cent?", { exact: true })).toBeVisible();
    await editor.press("Enter");
    await expect(page.locator(".assistant")).toHaveCount(4);
    await expect(usage).toContainText("Usage unavailable");
    mode("compact-no-usage");
    const palette = async (text: string) => {
      await page
        .getByRole("button", { name: /Commands/ })
        .first()
        .click();
      await page.getByRole("combobox", { name: "Search commands" }).fill(text);
      await page.getByRole("option", { name: new RegExp(text) }).click();
    };
    await editor.fill("Keep my draft");
    await palette("Compact now");
    await expect(editor).toHaveValue("Keep my draft");
    await expect(page.getByText("Context compacted", { exact: true })).toHaveCount(2);
    await expect(usage).toContainText("Usage unavailable");
    expect(readFileSync(join(home, "prompts"), "utf8")).not.toContain("/compact");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("shared document updates reach only the next agent input", async ({ page }, info) => {
  const { execFileSync } = await import("node:child_process");
  const home = mkdtempSync("/tmp/sp4d-ui-");
  installProviders(home);
  writeFileSync(join(home, "mode"), "queue");
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    const start = async (text: string) => {
      await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
      await message.fill(text);
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.locator(".user")).toHaveText(text);
      const id = page.url().split("/").at(-1) ?? "";
      return join(home, "w", id.replaceAll("-", "").slice(0, 20), ".spindle/spindle");
    };
    const writer = await start("Publish plan");
    execFileSync(writer, ["docs", "write", "plan.md", "--create"], { input: "5%" });
    await page.getByText("Add thread to this task").click();
    const reader = await start("Check rollout");
    const prompts = () => readFileSync(join(home, "prompts"), "utf8").trim().split("\n");
    await expect.poll(() => prompts().length).toBe(2);
    expect(execFileSync(reader, ["docs", "read", "plan.md"], { encoding: "utf8" })).toBe("5%");
    await message.fill("Verify the limit");
    execFileSync(writer, ["docs", "write", "plan.md", "--if-version", "1"], { input: "8%" });
    await expect(message).toHaveValue("Verify the limit");
    await expect(page.locator(".turn-time")).toContainText("Working");
    await page.screenshot({ path: info.outputPath("working.png") });
    await message.press("Enter");
    await expect(page.locator(".queued-text")).toHaveText("Verify the limit");
    expect(prompts()).toHaveLength(2);
    writeFileSync(join(home, "mode"), "ok");
    await expect.poll(() => prompts().length).toBe(3);
    expect(prompts()[2]).toContain("updated from v1 to v2");
    await expect(page.locator(".user")).toHaveText(["Check rollout", "Verify the limit"]);
    await expect(page.locator("article")).not.toContainText("plan.md");
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await page.screenshot({ path: info.outputPath("followup-dark.png") });
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("resolve a conflicting theme without discarding other preferences", async ({
  page,
  context,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-theme-"));
  const server = await launch(home);
  try {
    await page.goto(server.url);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const other = await context.newPage();
    await other.goto(page.url());
    await button("Settings").click();
    await button("System").click();
    await page.getByLabel("Group sidebar by").selectOption("task");
    await other.getByRole("button", { name: "Toggle theme" }).click();
    await expect(button("Save changes")).toBeDisabled();
    await button("Use saved theme").click();
    await button("Shortcuts").click();
    await page.getByLabel("Next waiting thread").selectOption("KeyJ");
    await button("Save changes").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.reload();
    await button("Settings").click();
    await expect(button("Dark")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Group sidebar by")).toHaveValue("task");
    await button("Shortcuts").click();
    await expect(page.getByLabel("Next waiting thread")).toHaveValue("KeyJ");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
test("sibling question reopens a settled recipient and resumes once", async ({ page }, info) => {
  const { execFileSync } = await import("node:child_process");
  const home = mkdtempSync("/tmp/sp4h-ui-");
  const server = await launch(home);
  try {
    await page.goto(server.url);
    async function send(text: string) {
      await page.getByRole("textbox", { name: "Message", exact: true }).fill(text);
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.locator(".user")).toHaveText(text);
      return page.url().split("/").at(-1) ?? "";
    }
    const api = await send("Checkout API");
    await expect(page.locator(".turn-time")).toContainText("Worked for", { timeout: 15000 });
    await page.getByText("Thread actions…").click();
    await page.getByRole("button", { name: "Settle thread…", exact: true }).click();
    await page.getByRole("button", { name: "Settle thread", exact: true }).click();
    await page.getByText("Add thread to this task").click();
    const form = await send("Checkout form");
    const cli = (id: string, ...args: string[]) =>
      JSON.parse(
        execFileSync(
          join(home, "w", id.replaceAll("-", "").slice(0, 20), ".spindle/spindle"),
          ["thread", ...args, "--json"],
          { encoding: "utf8" },
        ),
      );
    const { questionId } = cli(form, "ask", api, "Which field links to confirmation?");
    const wait = page.getByText("Waiting on thread · Checkout API", { exact: true });
    await expect(wait).toBeVisible();
    await expect(page.locator(".turn-time")).toContainText("Worked for", { timeout: 15000 });
    await expect(wait).toBeVisible();
    await page.screenshot({ path: info.outputPath("waiting.png") });
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await page.screenshot({ path: info.outputPath("waiting-dark.png") });
    expect(cli(api, "inbox")[0].questionId).toBe(questionId);
    expect(cli(api, "reply", questionId, "Use orderId").status).toBe("Queued");
    expect(cli(api, "reply", questionId, "Use orderId").status).toBe("Already answered");
    await expect(wait).toHaveCount(0);
    await expect(page.getByText("Use orderId", { exact: true })).toHaveCount(1);
    await expect(page.locator(".assistant")).toHaveCount(2, { timeout: 15000 });
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("stop active turn keeps edits, respects overlays and holds queued work", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-stop-"));
  installProviders(home);
  const mode = (s: string) => writeFileSync(join(home, "mode"), s);
  mode("stubborn");
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    const msg = page.getByRole("textbox", { name: "Message", exact: true });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const send = async (text: string) => {
      await msg.fill(text);
      await button("Send").click();
    };
    await send("Fix rounding");
    await expect(page.locator(".assistant")).toContainText("Rounding the subtotal");
    await msg.fill("Run suite");
    await button("Queue for next turn").click();
    await expect(page.locator(".queued-text")).toHaveText("Run suite");
    await msg.fill("/");
    await expect(page.locator("#commands")).toBeVisible();
    await msg.press("Escape");
    await expect(page.locator("#commands")).toBeHidden();
    await msg.dispatchEvent("keydown", { code: "Escape", key: "Escape", isComposing: true });
    await msg.fill("Keep draft");
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.press("Escape");
    await expect(button("Stop")).toBeEnabled();
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Stop active");
    await page.locator("#choices").getByText("Stop active turn").click();
    await expect(button("Stopping…")).toBeDisabled();
    await expect(page.getByText(/Stopped by you.*unknown/)).toBeVisible();
    await expect(msg).toHaveValue("Keep draft");
    await expect(page.locator(".assistant")).toContainText("Rounding the subtotal");
    expect(readFileSync(readFileSync(join(home, "edit"), "utf8"), "utf8")).toBe("round(subtotal)");
    mode("ok");
    await send("Summarize");
    await expect(button("Send queued messages")).toBeEnabled();
    await expect(page.locator(".user")).toHaveText(["Fix rounding", "Summarize"]);
    await button("Send queued messages").click();
    await expect(page.locator(".user")).toHaveText(["Fix rounding", "Summarize", "Run suite"]);
    await expect(page.locator(".assistant")).toHaveCount(3);
    mode("queue");
    await send("Continue");
    await button("Stop").click();
    await expect(page.getByText(/Stopped by you/)).toHaveCount(2);
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("shortcuts");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: /Stop active turn shortcut/ }).press("Alt+Shift+x");
    await button("Save changes").click();
    await page.reload();
    await send("Check again");
    await msg.press("Escape");
    await expect(button("Stop")).toBeEnabled();
    await msg.press("Alt+Shift+x");
    await expect(page.getByText(/Stopped by you/)).toHaveCount(3);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("restart during stop waits for the stubborn provider and never replays the prompt", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-stop-restart-"));
  installProviders(home);
  writeFileSync(join(home, "mode"), "stubborn");
  const start = () => launch(home, `${home}:${process.env.PATH}`, "", true);
  let server = await start();
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    const msg = page.getByRole("textbox", { name: "Message", exact: true });
    await msg.fill("Fix rounding");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".assistant")).toContainText("Rounding the subtotal");
    const url = page.url();
    await msg.fill("Check tests");
    await page.getByRole("button", { name: "Queue for next turn" }).click();
    await expect(page.locator(".queued-text")).toHaveText("Check tests");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("stopTurn") && r.ok()),
      page.getByRole("button", { name: "Stop", exact: true }).click(),
    ]);
    await expect(page.getByRole("button", { name: "Stopping…" })).toBeDisabled();
    await page.goto("about:blank");
    await server.stop("SIGKILL");
    server = await start();
    await openSession(page, server.url);
    await page.goto(url);
    await expect(page.getByText(/Stopped by you/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Send queued messages" })).toBeEnabled();
    await expect(page.locator(".assistant")).toContainText("Rounding the subtotal");
    expect(readFileSync(join(home, "prompts"), "utf8").trim().split("\n")).toHaveLength(1);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("Claude modes preserve the draft, confirm live switches, retry and resume", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-modes-"));
  installProviders(home);
  const simulate = (state: string) => writeFileSync(join(home, "mode"), state);
  const path = `${home}:${process.env.PATH}`;
  let server = await launch(home, path);
  try {
    await page.goto(server.url);
    const picker = page.getByRole("combobox", { name: "Mode", exact: true });
    const editor = page.getByLabel("Message", { exact: true });
    await expect(picker).toHaveCount(0);
    await editor.press("Shift+Tab");
    await expect(editor).not.toBeFocused();
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("claude");
    await expect(picker).toHaveValue("auto");
    await editor.fill("Inspect notification retries");
    await editor.selectText();
    for (const extra of [{ repeat: true }, { isComposing: true }, { altKey: true }]) {
      await editor.dispatchEvent("keydown", { key: "Tab", shiftKey: true, ...extra });
      await expect(picker).toHaveValue("auto");
    }
    for (const next of ["manual", "acceptEdits", "plan", "dontAsk", "auto"]) {
      await page.keyboard.press("Shift+Tab");
      await expect(picker).toHaveValue(next);
      await expect(editor).toBeFocused();
      await expect(editor).toHaveJSProperty("selectionStart", 0);
      await expect(editor).toHaveJSProperty("selectionEnd", "Inspect notification retries".length);
    }
    simulate("no-auto");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("mode unavailable");
    await expect(editor).toHaveValue("Inspect notification retries");
    await picker.selectOption("manual");
    simulate("reject-switch");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Working in manual")).toBeVisible();
    await page.getByRole("button", { name: "Commands", exact: false }).first().click();
    await page.getByRole("combobox", { name: "Search commands" }).fill("Change Claude mode");
    await expect(page.getByText("Shift+Tab cycles modes in the message field")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(picker).toBeFocused();
    await editor.fill("Keep the existing draft");
    await editor.press("Shift+Tab");
    const retry = page.getByRole("button", { name: "Retry Accept edits" });
    await expect(retry).toBeVisible();
    await expect(picker).toHaveValue("manual");
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue("Keep the existing draft");
    simulate("ok");
    await retry.click();
    await expect(picker).toHaveValue("acceptEdits");
    await expect(picker).toBeFocused();
    await expect(page.getByText(/Switched to acceptEdits/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
    await expect(picker).toBeEnabled();
    await editor.press("Shift+Tab");
    await expect(picker).toHaveValue("plan");
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue("Keep the existing draft");
    await expect(picker).toBeEnabled();
    await editor.fill("/rev");
    await expect(page.locator("#commands")).toBeVisible();
    await editor.press("Shift+Tab");
    await expect(picker).toHaveValue("plan");
    await picker.selectOption("acceptEdits");
    await expect(picker).toHaveValue("acceptEdits");
    const thread = new URL(page.url()).pathname;
    await server.stop();
    server = await launch(home, path);
    await openSession(page, server.url);
    await page.goto(new URL(thread, server.url).href);
    await expect(picker).toHaveValue("acceptEdits");
    simulate("show-mode");
    await editor.fill("Continue");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Resumed in acceptEdits")).toBeVisible();
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("compact thread status survives reload and fits narrow views", async ({ page }, info) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-status-"));
  installProviders(home);
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("codex");
    writeFileSync(join(home, "mode"), "queue");
    await page
      .getByLabel("Message", { exact: true })
      .fill("Restore login redirect after session timeout");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page).toHaveURL(/\/thread\/[^/]+$/);
    const row = page.locator("nav .thread-status");
    await expect(row).toHaveText(/^Working \d+s$/);
    await page.reload();
    await expect(row).toHaveText(/^Working \d+s$/);
    await page.clock.setFixedTime(Date.now() + 480000);
    await page.reload();
    await expect(row).toHaveText("Working 8m");
    await expect(page.locator("aside .thread-status")).toHaveText("Working 8m");
    await page.screenshot({ path: info.outputPath("desktop.png") });
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await page.screenshot({ path: info.outputPath("alternate.png") });
    await page.keyboard.press("Meta+k");
    await expect(page.locator("#choices .thread-status")).toHaveText("Working 8m");
    await page.keyboard.press("Escape");
    for (const width of [800, 320]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    const navHeight = () => page.locator("nav").evaluate((el) => el.getBoundingClientRect().height);
    const height = await navHeight();
    await page.keyboard.press("Tab");
    await page.locator("nav a:has(.thread-status)").focus();
    expect(await row.evaluate((el) => getComputedStyle(el, "::after").position)).toBe("fixed");
    expect(await navHeight()).toBe(height);
    await page.screenshot({ path: info.outputPath("mobile.png") });
    writeFileSync(join(home, "mode"), "ok");
    await expect(row).toHaveText("Waiting");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("return recap respects the delay, draft, dismissal and manual commands", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-recap-"));
  const server = await launch(home);
  try {
    await openSession(page, server.url);
    const editor = page.getByRole("textbox", { name: "Message", exact: true });
    await editor.fill("Export filtered orders");
    await editor.press("Enter");
    await expect(page.locator(".assistant")).toContainText("your files.");
    await editor.fill("Keep this draft");
    const card = page.locator(".thread-recap");
    async function command(name: string) {
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("combobox", { name: "Search commands" }).fill(name);
      await page.locator("#choices button").filter({ hasText: name }).first().click();
    }
    await expect(page.locator(".turn-time")).toContainText("Worked for");
    let now = Date.now() + 1000;
    async function away(ms: number) {
      await page.clock.setFixedTime(now);
      await page.evaluate(() => {
        window.dispatchEvent(new Event("blur"));
      });
      now += ms;
      await page.clock.setFixedTime(now);
      await page.evaluate(() => {
        window.dispatchEvent(new Event("focus"));
      });
    }
    await away(599000);
    await expect(card).toHaveCount(0);
    await away(600000);
    await expect(card).toContainText("Export filtered orders");
    await card.getByText("Dismiss").click();
    await away(660000);
    await expect(card).toHaveCount(0);
    await command("Recap this thread");
    await expect(card).toContainText("No next step stated");
    await expect(editor).toHaveValue("Keep this draft");
    await command("Recap on return");
    await expect(page.locator("#recap")).toBeFocused();
    await page.locator("#recapMinutes").fill("0");
    await expect(page.getByText("Save changes", { exact: true })).toBeDisabled();
    await page.locator("#recapMinutes").fill("2");
    await page.locator("#recap").selectOption("off");
    await page.getByText("Save changes", { exact: true }).click();
    await editor.press("Enter");
    await expect(page.locator(".assistant")).toHaveCount(2);
    await card.getByText("Refresh").click();
    await expect(card).toBeFocused();
    await expect(card).toContainText("Keep this draft");
    await page.reload();
    await expect(page.locator(".assistant")).toHaveCount(2);
    await away(700000);
    await expect(card).toHaveCount(0);
    await command("Recap this thread");
    await expect(card).toContainText("Keep this draft");
    await page.route("**/api/history?*", (route) => route.abort());
    await page.reload();
    await expect(page.getByText("Unable to load this conversation.")).toBeVisible();
    await command("Recap this thread");
    await expect(card).toContainText("Recap unavailable");
    await page.unroute("**/api/history?*");
    await card.getByText("Retry").click();
    await expect(card).toBeFocused();
    await expect(card).toContainText("Keep this draft");
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("ignored Claude modes follow Settings, picker and Shift+Tab without changing permissions", async ({
  page,
}) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-ignore-"));
  installProviders(home);
  const server = await launch(home, `${home}:${process.env.PATH}`);
  try {
    await page.goto(server.url);
    await page.getByRole("combobox", { name: "Client", exact: true }).selectOption("claude");
    const picker = page.locator("#claude-mode");
    const editor = page.getByLabel("Message", { exact: true });
    await editor.fill("Keep this draft");
    async function settings() {
      await page
        .getByRole("button", { name: /Commands/ })
        .first()
        .click();
      await page.getByRole("combobox", { name: "Search commands" }).fill("Claude modes to ignore");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("checkbox", { name: "Auto", exact: true })).toBeFocused();
    }
    await settings();
    const boxes = page.getByRole("group", { name: "Claude modes to ignore" }).getByRole("checkbox");
    const save = page.getByRole("button", { name: "Save changes" });
    for (const box of await boxes.all()) await box.check();
    await expect(save).toBeDisabled();
    await expect(page.getByText(/Leave at least one mode/)).toBeVisible();
    await boxes.nth(3).uncheck();
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "ignoredClaudeModes") {
          Storage.prototype.setItem = write;
          throw new Error("Storage full");
        }
        write.call(this, key, value);
      };
    });
    await save.click();
    await expect(page.getByText(/Could not save all preferences/)).toBeVisible();
    await expect(boxes.nth(0)).toBeChecked();
    await save.click();
    await expect(picker).toHaveValue("auto");
    await expect(picker.locator("option")).toHaveText(["Auto", "Plan"]);
    await editor.press("Shift+Tab");
    await expect(picker).toHaveValue("plan");
    await expect(picker.locator("option")).toHaveCount(1);
    await expect(editor).toHaveValue("Keep this draft");
    await editor.press("Shift+Tab");
    await expect(editor).not.toBeFocused();
    await page.reload();
    await expect(picker).toHaveValue("plan");
    await expect(picker.locator("option")).toHaveCount(1);
    await settings();
    await page.getByRole("button", { name: "Reset section" }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(picker.locator("option")).toHaveCount(1);
    await settings();
    await page.getByRole("button", { name: "Reset section" }).click();
    await save.click();
    await expect(picker.locator("option")).toHaveCount(5);
    await editor.fill("Review the changes");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".claude-mode[data-live=true]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
    await settings();
    await boxes.nth(3).check();
    await boxes.nth(4).check();
    await save.click();
    await expect(picker).toHaveValue("plan");
    await editor.press("Shift+Tab");
    await expect(picker).toHaveValue("auto");
    await expect(picker.locator("option")).toHaveCount(3);
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("sibling threads permission follows the task in the inspector", async ({ page }) => {
  const home = mkdtempSync(join(tmpdir(), "spindle-policy-"));
  const server = await launch(home);
  try {
    await openSession(page, server.url);
    const inspector = page.locator("aside");
    const policy = inspector.getByRole("combobox", { name: "Sibling threads", exact: true });
    const message = page.getByLabel("Message", { exact: true });
    const send = page.getByRole("button", { name: "Send", exact: true });
    await expect(policy).toHaveCount(0);
    await message.fill("Export receipts");
    await send.click();
    await expect(policy).toHaveValue("Ask me first");
    await expect(page.locator("form").getByLabel("Sibling threads")).toHaveCount(0);
    await page.route("**/api/decide*", (route) => route.abort(), { times: 1 });
    await policy.selectOption("Never");
    const alert = inspector.locator(".assignment-policy").getByRole("alert");
    await expect(alert).toHaveText("Couldn’t save. Choose the option again.");
    await expect(policy).toHaveValue("Ask me first");
    await policy.selectOption("Never");
    await expect(policy).toHaveValue("Never");
    await expect(alert).toHaveCount(0);
    await inspector.getByText("Add thread to this task").click();
    await message.fill("Check print layout");
    await send.click();
    await expect(inspector.getByText("Task · 2 threads")).toBeVisible();
    await expect(policy).toHaveValue("Never");
    await page.setViewportSize({ width: 390, height: 800 });
    await message.fill("Keep this draft");
    await page.keyboard.press("ControlOrMeta+k");
    await page
      .getByRole("combobox", { name: "Search commands" })
      .fill("Sibling threads permission");
    await page.getByRole("option", { name: /Sibling threads permission/ }).press("Enter");
    await expect(policy).toBeFocused();
    await expect(policy).toBeInViewport();
    await expect(policy).toHaveValue("Never");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(message).toHaveValue("Keep this draft");
    await page.getByRole("button", { name: "Inspector", exact: true }).click();
    await server.stop();
    await expect(policy).toBeDisabled();
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
