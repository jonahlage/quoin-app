import { expect, test } from "@playwright/test";

/**
 * A scatter stroke with a picked barrel posts that the piece was scattered.
 */
test("a scatter stroke says how many pieces landed", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator('#builder-pieces button[data-piece="barrel"]').click();
  await expect(note).toHaveText("Barrel is picked. Click the ground to place it.");
  await page.locator("#builder-scatter").click();
  await page.locator("#builder-view").click();
  await expect(note).toHaveText("Scattered the piece.");
});
