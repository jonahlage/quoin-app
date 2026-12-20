import { expect, test } from "@playwright/test";

/**
 * Asking for a blank yard says to choose, and the blank-yard question is shown.
 */
test("asking for a blank yard says to choose", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator("#builder-blank").click();
  await expect(note).toHaveText("Choose a blank yard.");
  await expect(page.locator("#builder-blank-ask")).toBeVisible();
});
