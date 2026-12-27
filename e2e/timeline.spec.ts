import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("prompt timeline previews, jumps, retries and preserves the draft", async ({ page }) => {
  const home = mkdtempSync("/tmp/sp-timeline-");
  const id = execFileSync(process.execPath, ["--import", "tsx", "e2e/timeline-seed.mts", home], {
    encoding: "utf8",
  }).trim();
  const server = spawn(process.execPath, ["--import", "tsx", "apps/cli/index.ts", "serve"], {
    env: { ...process.env, SPINDLE_HOME: home, SPINDLE_PORT: "15886" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const url = new URL(String((await once(server.stdout, "data"))[0]).trim());
    await page.goto(url.href);
    await page.getByPlaceholder(/Message Spindle/).waitFor();
    await page.goto(new URL(`/thread/${id}`, url).href);
    const strip = page.locator(".prompt-strip");
    const draft = page.getByPlaceholder(/Message Spindle/);
    await expect(strip.locator("span")).toHaveCount(8);
    const conversation = page.getByRole("article", { name: "Conversation" });
    const pageOverflow = () =>
      page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    await expect.poll(pageOverflow).toBe(0);
    await expect.poll(() => conversation.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const bottom = page.getByRole("button", { name: "Scroll to bottom" });
    const remaining = () =>
      conversation.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
    await expect(bottom).toBeHidden();
    await conversation.evaluate((el) => el.scrollBy(0, -12));
    await expect(bottom).toHaveCSS("opacity", "1");
    await expect(bottom).toHaveCSS("transition-duration", "0.19s, 0.19s");
    await bottom.press("Enter");
    await expect(conversation).toBeFocused();
    await expect.poll(remaining).toBeLessThanOrEqual(1);
    await expect(bottom).toBeHidden();
    await draft.fill("Keep this draft");
    const second = { position: { x: 4, y: 12 } };
    await strip.hover(second);
    await expect(page.locator(".prompt-preview")).toContainText("pending flag");
    await strip.click(second);
    const prompts = page.locator("[data-prompt]");
    await expect(prompts.nth(1)).toBeFocused();
    await page.getByRole("button", { name: "Previous turn" }).click();
    await expect(prompts.first()).toBeFocused();
    const readingPosition = await conversation.evaluate((el) => el.scrollTop);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    expect(await conversation.evaluate((el) => el.scrollTop)).toBe(readingPosition);
    await strip.press("End");
    await strip.press("ArrowUp");
    await strip.press("Enter");
    await expect(prompts.nth(6)).toBeFocused();
    await page.getByRole("button", { name: "Next turn" }).click();
    await expect(prompts.last()).toBeFocused();
    await draft.focus();
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("jump to prompt");
    await page.getByRole("option", { name: /Jump to prompt/ }).click();
    const find = page.getByRole("combobox", { name: "Find a prompt" });
    await expect(find).toBeFocused();
    await find.fill("no such entry");
    await expect(page.getByText(/No matching prompts/)).toBeVisible();
    await find.fill("smallest");
    await find.press("Enter");
    await expect(prompts.nth(1)).toBeFocused();
    // During fade-out the button can still be visible but unavailable in the palette.
    await expect(bottom).toBeEnabled();
    await expect(bottom).toBeVisible();
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("scroll to bottom");
    await page.getByRole("option", { name: /Scroll to bottom/ }).click();
    await expect.poll(remaining).toBeLessThanOrEqual(1);
    await expect(bottom).toBeHidden();
    const first = page.locator(".user").first();
    const position = await first.getAttribute("data-prompt");
    await first.evaluate((el) => el.removeAttribute("data-prompt"));
    await strip.press("Home");
    await strip.press("Enter");
    const retry = page.getByRole("button", { name: "Retry", exact: true });
    await expect(retry).toBeFocused();
    await first.evaluate((el, value) => el.setAttribute("data-prompt", String(value)), position);
    await retry.click();
    await expect(first).toBeFocused();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 375, height: 760 });
    await expect(strip).toBeHidden();
    const mobile = page.getByRole("button", { name: "8 prompts" });
    await mobile.click();
    await find.press("Escape");
    await expect(mobile).toBeFocused();
    await mobile.click();
    await page.getByRole("option", { name: /Test double clicks/ }).click();
    await expect(prompts.nth(3)).toBeFocused();
    await expect.poll(pageOverflow).toBe(0);
    await expect(draft).toBeInViewport();
    await expect(bottom).toBeInViewport();
    await expect(bottom).toHaveCSS("transition-property", "filter");
    await bottom.click();
    await expect.poll(remaining).toBeLessThanOrEqual(1);
    await expect(draft).toHaveValue("Keep this draft");
  } finally {
    server.kill();
    await once(server, "exit");
    rmSync(home, { recursive: true, force: true });
  }
});
