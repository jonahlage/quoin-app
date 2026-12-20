import { expect, test } from "@playwright/test";

/**
 * The first Keep fills an empty slot. A later Keep asks before replacing it, and another note makes Keep ask again.
 */
test("a full slot asks before Keep replaces it, and another note asks again", async ({ page }) => {
  await page.goto("/builder.html");
  const keep = page.locator('[data-save-slot="0"]');
  const note = page.locator("#builder-note");
  await expect(keep).toBeVisible();
  await keep.click();
  await expect(note).toHaveText("Kept slot 1.");
  await keep.click();
  await expect(note).toHaveText("Slot 1 already holds a yard. Click Keep 1 again to replace it.");
  await page.locator('#builder-pieces button[data-piece="barrel"]').click();
  await expect(note).toHaveText("Barrel is picked. Click the ground to place it.");
  await keep.click();
  await expect(note).toHaveText("Slot 1 already holds a yard. Click Keep 1 again to replace it.");
  await keep.click();
  await expect(note).toHaveText("Kept slot 1.");
});
