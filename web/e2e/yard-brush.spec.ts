import { expect, test } from "@playwright/test";

/**
 * A raise stroke on the ground posts that Raise changed the yard.
 */
test("a ground stroke says which tool changed the yard", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator('#builder-ground button[data-brush="raise"]').click();
  await page.locator("#builder-view").click();
  await expect(note).toHaveText("Raise changed the ground.");
});
