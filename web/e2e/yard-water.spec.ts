import { expect, test } from "@playwright/test";

/**
 * Moving the water level posts where the water sits.
 */
test("moving the water level says where it sits", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator("#builder-water-level").fill("0.4");
  await expect(note).toHaveText("Water level is 0.4.");
});
