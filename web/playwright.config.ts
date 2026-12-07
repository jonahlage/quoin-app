import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 900_000,
  expect: { timeout: 20_000 },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5173",
    viewport: { width: 1280, height: 720 },
    headless: true,
    reducedMotion: "reduce",
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
});
