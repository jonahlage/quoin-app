import { expect, test } from "@playwright/test";

/**
 * Hiding and showing the pieces tray each post which of those happened.
 */
test("hiding or showing the tray says which", async ({ page }) => {
  await page.goto("/builder.html");
  const note = page.locator("#builder-note");
  const toggle = page.locator("#builder-tray-toggle");
  await toggle.click();
  await expect(note).toHaveText("Tray hidden.");
  await toggle.click();
  await expect(note).toHaveText("Tray shown.");
});

/**
 * A hidden tray stays hidden after a reload, the yard view grows, and showing the tray puts the view back.
 */
test("a hidden tray stays hidden and the view grows", async ({ page }) => {
  await page.goto("/builder.html");
  const view = page.locator("#builder-view");
  const toggle = page.locator("#builder-tray-toggle");
  await expect(toggle).toHaveText("Hide pieces");
  const openWidth = await view.evaluate((el) => el.getBoundingClientRect().width);
  await toggle.click();
  await expect(toggle).toHaveText("Show pieces");
  await expect.poll(async () => view.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(openWidth + 300);
  expect(await page.evaluate(() => localStorage.getItem("quoin-builder-tray"))).toBe("closed");
  await page.reload();
  await expect(toggle).toHaveText("Show pieces");
  await expect.poll(async () => view.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(openWidth + 300);
  await toggle.click();
  await expect(toggle).toHaveText("Hide pieces");
  expect(await page.evaluate(() => localStorage.getItem("quoin-builder-tray"))).toBe("open");
  await expect.poll(async () => view.evaluate((el) => el.getBoundingClientRect().width)).toBeLessThan(openWidth + 40);
});
