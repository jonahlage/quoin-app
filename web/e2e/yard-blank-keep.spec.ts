import { expect, test } from "@playwright/test";

/**
 * Escape from the blank-yard question keeps this yard and hides the question.
 */
test("escape from the blank question says the yard stays", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator("#builder-blank").click();
  await expect(page.locator("#builder-blank-ask")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(note).toHaveText("Kept this yard.");
  await expect(page.locator("#builder-blank-ask")).toBeHidden();
});
