import { expect, test } from "@playwright/test";

/**
 * Duplicate says when there is nothing to duplicate, and says when a placed piece is duplicated.
 */
test("a duplicate says what happened", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.keyboard.press("Control+d");
  await expect(note).toHaveText("Nothing to duplicate.");
  await page.locator('#builder-pieces button[data-piece="barrel"]').click();
  await page.locator("#builder-view").click();
  await expect(note).toHaveText("Placed Barrel.");
  await page.keyboard.press("Control+d");
  await expect(note).toHaveText("Duplicated the piece.");
});
