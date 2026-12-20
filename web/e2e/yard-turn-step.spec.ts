import { expect, test } from "@playwright/test";

/**
 * Choosing 15 degrees or 90 degrees posts which turn step is on.
 */
test("choosing a turn step says which one", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator("#builder-turn-15").click();
  await expect(note).toHaveText("Turn step is 15°.");
  await page.locator("#builder-turn-90").click();
  await expect(note).toHaveText("Turn step is 90°.");
});
