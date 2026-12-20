import { expect, test } from "@playwright/test";

/**
 * Undo posts that the last change was undone, a second undo says there is nothing to undo, and redo posts that the change was redone.
 */
test("undo and redo say whether the yard changed", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator('#builder-pieces button[data-piece="barrel"]').click();
  await page.locator("#builder-view").click();
  await expect(note).toHaveText("Placed Barrel.");
  await page.keyboard.press("Control+z");
  await expect(note).toHaveText("Undid the last change.");
  await page.keyboard.press("Control+z");
  await expect(note).toHaveText("Nothing to undo.");
  await page.keyboard.press("Control+y");
  await expect(note).toHaveText("Redid the change.");
});
