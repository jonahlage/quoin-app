import { expect, test } from "@playwright/test";

/**
 * Arming scatter says it is ready, and clicking it again says scatter is off.
 */
test("arming scatter says whether it is ready", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  const scatter = page.locator("#builder-scatter");
  await scatter.click();
  await expect(note).toHaveText("Scatter is ready.");
  await scatter.click();
  await expect(note).toHaveText("Scatter is off.");
});
