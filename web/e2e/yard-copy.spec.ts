import { expect, test } from "@playwright/test";

/**
 * Copy and paste say when there is nothing to copy or paste, and say when a placed piece is copied and pasted.
 */
test("a copy and a paste say what happened", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.keyboard.press("Control+c");
  await expect(note).toHaveText("Nothing to copy.");
  await page.keyboard.press("Control+v");
  await expect(note).toHaveText("Nothing to paste.");
  await page.locator('#builder-pieces button[data-piece="barrel"]').click();
  await page.locator("#builder-view").click();
  await expect(note).toHaveText("Placed Barrel.");
  await page.keyboard.press("Control+c");
  await expect(note).toHaveText("Copied the piece.");
  await page.keyboard.press("Control+v");
  await expect(note).toHaveText("Pasted the piece.");
});
