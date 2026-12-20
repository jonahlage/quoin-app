import { expect, test } from "@playwright/test";

/**
 * Escape un-picks a picked tile, posts that the pick is cleared, and leaves the tile unpressed.
 */
test("escape un-picks a tile and says the pick is cleared", async ({ page }) => {
  await page.goto("/builder.html");
  const barrel = page.locator('#builder-pieces button[data-piece="barrel"]');
  const note = page.locator("#builder-note");
  await barrel.click();
  await expect(note).toHaveText("Barrel is picked. Click the ground to place it.");
  await page.keyboard.press("Escape");
  await expect(note).toHaveText("Pick cleared.");
  await expect(barrel).toHaveAttribute("aria-pressed", "false");
});
