import { expect, test } from "@playwright/test";

/**
 * Changing snap posts the size that is on. The note starts empty.
 */
test("changing snap says which size is on", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  await expect(note).toHaveText("");
  await page.locator("#builder-snap").click();
  await expect(note).toHaveText("Snap 0.25 m.");
});
