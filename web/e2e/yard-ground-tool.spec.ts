import { expect, test } from "@playwright/test";

/**
 * Arming Raise says that tool is ready, and clicking it again says the ground tool is off.
 */
test("arming a ground tool says which one is ready", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  const raise = page.locator("#builder-ground button", { hasText: "Raise" });
  await raise.click();
  await expect(note).toHaveText("Raise is ready.");
  await raise.click();
  await expect(note).toHaveText("The ground tool is off.");
});
