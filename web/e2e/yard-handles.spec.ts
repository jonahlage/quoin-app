import { expect, test } from "@playwright/test";

/**
 * Choosing rotate handles posts that the rotate handles are on.
 */
test("choosing rotate handles says so", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator("#builder-rotate").click();
  await expect(note).toHaveText("Rotate handles.");
});
