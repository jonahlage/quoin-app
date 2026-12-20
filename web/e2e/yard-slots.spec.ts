import { expect, test } from "@playwright/test";

/**
 * Keeping a yard marks that slot as filled, and a reload still shows that slot kept and the next slot empty.
 */
test("keeping a yard marks that slot, and a reload still shows it", async ({ page }) => {
  await page.goto("/builder.html");
  const open = page.locator('[data-open-slot="0"]');
  await expect(open).toBeVisible();
  await expect(open).not.toHaveClass(/is-on/);
  await expect(open).toHaveAttribute("title", "This slot is empty");
  await page.locator('[data-save-slot="0"]').click();
  await expect(page.locator("#builder-note")).toHaveText("Kept slot 1.");
  await expect(open).toHaveClass(/is-on/);
  await expect(open).toHaveAttribute("title", "Open the yard kept in this slot");
  await page.reload();
  await expect(page.locator('[data-open-slot="0"]')).toHaveClass(/is-on/);
  await expect(page.locator('[data-open-slot="1"]')).not.toHaveClass(/is-on/);
});
