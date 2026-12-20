import { expect, test } from "@playwright/test";

/**
 * Showing and hiding the grid each post which of those happened.
 */
test("showing and hiding the grid says which", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.keyboard.press("KeyH");
  await expect(note).toHaveText("Grid shown.");
  await page.keyboard.press("KeyH");
  await expect(note).toHaveText("Grid hidden.");
});
