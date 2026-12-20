import { expect, test } from "@playwright/test";

/**
 * A search that matches no tiles shows that no pieces match, and a search that matches hides that line.
 */
test("a search that leaves no tiles says so", async ({ page }) => {
  await page.goto("/builder.html");
  const empty = page.locator("#builder-empty");
  await expect(empty).toBeHidden();
  await page.locator("#builder-find").fill("dragon");
  await expect(empty).toBeVisible();
  await expect(empty).toHaveText("No pieces match.");
  await page.locator("#builder-find").fill("barrel");
  await expect(empty).toBeHidden();
});
