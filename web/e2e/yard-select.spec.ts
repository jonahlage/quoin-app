import { expect, test } from "@playwright/test";

/**
 * Clicking a placed barrel posts that the barrel is selected.
 */
test("clicking a placed piece says which one is selected", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  const canvas = page.locator("#builder-view");
  await page.locator('#builder-pieces button[data-piece="barrel"]').click();
  await canvas.click();
  await expect(note).toHaveText("Placed Barrel.");
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error("The yard canvas has no box.");
  }
  // Clear the leftover pick, then click the barrel so the note is a selection, not a place.
  await canvas.click({ position: { x: 12, y: box.height - 12 } });
  await canvas.click();
  await expect(note).toHaveText("Barrel selected.");
});
