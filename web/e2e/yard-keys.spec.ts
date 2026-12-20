import { expect, test } from "@playwright/test";

/**
 * Hiding and showing the key sheet each post which of those happened.
 */
test("hiding or showing the keys says which", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  const toggle = page.locator("#builder-keys-toggle");
  await toggle.click();
  await expect(note).toHaveText("Keys hidden.");
  await toggle.click();
  await expect(note).toHaveText("Keys shown.");
});
