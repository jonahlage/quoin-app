import { expect, test } from "@playwright/test";

/**
 * The cabin glass doors can be picked from the tray and placed on the ground.
 */
test("the cabin glass doors can be picked and placed", async ({ page }) => {
  await page.goto("/builder.html");
  const doors = page.locator('#builder-pieces button[data-piece="glass-doors"]');
  const note = page.locator("#builder-note");
  await expect(doors).toBeVisible();
  await doors.click();
  await expect(note).toHaveText("Glass doors is picked. Click the ground to place it.");
  await page.locator("#builder-view").click();
  await expect(note).toHaveText("Placed Glass doors.");
});
