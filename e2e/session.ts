import { expect, type Page } from "@playwright/test";

// The launch page exchanges its one-time token asynchronously after load.
// Navigating away too soon can cancel the exchange.
export async function openSession(page: Page, url: string) {
  await page.goto(url);
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
}
