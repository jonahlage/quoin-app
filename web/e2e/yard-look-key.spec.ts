import { expect, test } from "@playwright/test";

/**
 * The key sheet names the look key as looking at the selection or the cabin.
 */
test("the look key names the selection and the cabin", async ({ page }) => {
  await page.goto("/builder.html");
  await expect(page.locator("#builder-keys-list")).toContainText("Look at the selection or the cabin");
});
