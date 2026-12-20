import { expect, test } from "@playwright/test";

/**
 * Moving the strength posts how hard the brush pushes.
 */
test("moving the strength says how hard the brush pushes", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await page.locator("#builder-strength").fill("0.4");
  await expect(note).toHaveText("Strength is 0.4.");
});
