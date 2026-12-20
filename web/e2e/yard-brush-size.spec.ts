import { expect, test } from "@playwright/test";

/**
 * Moving the brush size posts how wide the brush is.
 */
test("moving the brush size says how wide it is", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator("#builder-size").fill("2.5");
  await expect(note).toHaveText("Brush size is 2.5.");
});
