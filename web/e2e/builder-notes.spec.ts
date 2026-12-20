import { expect, test } from "@playwright/test";

/**
 * A pick, a place, a turn, and a delete each post a plain note, and clicking the picked tile again clears the pick.
 */
test("a pick, a place, a turn, and a delete each say what happened", async ({ page }) => {
  await page.goto("/builder.html");
  const barrel = page.locator('#builder-pieces button[data-piece="barrel"]');
  await expect(barrel).toBeVisible();
  await barrel.click();
  await expect(page.locator("#builder-note")).toHaveText("Barrel is picked. Click the ground to place it.");
  await expect(barrel).toHaveAttribute("aria-pressed", "true");
  await barrel.click();
  await expect(page.locator("#builder-note")).toHaveText("Pick cleared.");
  await expect(barrel).toHaveAttribute("aria-pressed", "false");
  await barrel.click();
  const canvas = page.locator("#builder-view");
  await canvas.click();
  await expect(page.locator("#builder-note")).toHaveText("Placed Barrel.");
  await page.keyboard.press("KeyR");
  await expect(page.locator("#builder-note")).toHaveText("Turned the piece by 90°.");
  await page.keyboard.press("Delete");
  await expect(page.locator("#builder-note")).toHaveText("Removed the piece.");
});
