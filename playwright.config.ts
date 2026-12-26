import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: process.env.CI ? 1 : undefined,
  use: { channel: "chrome", headless: true },
});
