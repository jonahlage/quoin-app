/**
 * Playwright runs the cabin browser tests against the Vite page.
 *
 * One worker, no retries, and a long timeout so a slow hall walk can finish.
 * The base URL is PLAYWRIGHT_BASE_URL, or http://localhost:5173 when that is
 * unset. Desktop Chrome, a 1280 by 720 view, and reduced motion are the
 * defaults. This file declares no functions.
 */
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
