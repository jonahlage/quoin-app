import { expect, test } from "@playwright/test";

/**
 * Opening import asks for a layout file and posts that a file should be chosen.
 */
test("import says to choose a layout file", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#builder-import-open").click();
  await chooser;
  await expect(note).toHaveText("Choose a layout file.");
});
