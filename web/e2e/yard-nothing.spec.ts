import { expect, test } from "@playwright/test";

/**
 * Turning or deleting with nothing selected posts that there is nothing to turn or remove.
 */
test("turning or deleting with nothing selected says so", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.keyboard.press("KeyR");
  await expect(note).toHaveText("Nothing to turn.");
  await page.keyboard.press("Delete");
  await expect(note).toHaveText("Nothing to remove.");
});
