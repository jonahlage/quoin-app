import { expect, test } from "@playwright/test";

/**
 * Switching night posts Night, and switching again posts Day. The note starts empty.
 */
test("switching night says day or night", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await expect(note).toHaveText("");
  await page.locator("#builder-night").click();
  await expect(note).toHaveText("Night.");
  await page.locator("#builder-night").click();
  await expect(note).toHaveText("Day.");
});
