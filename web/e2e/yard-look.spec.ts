import { expect, test } from "@playwright/test";

/**
 * Looking with nothing selected posts that there is nothing to look at.
 */
test("looking with nothing selected says so", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator("#builder-focus").click();
  await expect(note).toHaveText("Nothing to look at.");
});
