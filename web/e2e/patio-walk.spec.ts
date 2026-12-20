import { expect, test, type Page } from "@playwright/test";
import { patioWalk, yawToFace } from "../src/hall-frame.ts";

/**
 * Reads the visitor's floor position and heading from the page.
 */
async function feet(page: Page): Promise<{ x: number; z: number; yaw: number }> {
  const body = page.locator("body");
  const x = Number(await body.getAttribute("data-feet-x"));
  const z = Number(await body.getAttribute("data-feet-z"));
  const yaw = Number(await body.getAttribute("data-yaw"));
  return { x, z, yaw };
}

/**
 * Opening the glass doors walks to the patio rail and faces the valley.
 */
test("opening the glass doors stops at the rail looking at the valley", async ({ page }) => {
  await page.goto("/?shot=start");
  await expect(page.locator("body")).toHaveAttribute("data-place", "start");
  await expect.poll(async () => (await feet(page)).x).toBeCloseTo(0.05, 1);
  const hall = page.locator("#hall-view");
  const box = await hall.boundingBox();
  if (!box) {
    throw new Error("the hall is not on screen");
  }

  // From the start stand, 0.82 by 0.45 of the hall is the glass doors.
  await page.mouse.click(box.x + box.width * 0.82, box.y + box.height * 0.45);
  await expect(page.locator("body")).toHaveAttribute("data-place", "window");
  const exit = patioWalk();
  await expect.poll(async () => (await feet(page)).x).toBeCloseTo(exit.stand.x, 1);
  const stood = await feet(page);
  expect(Math.abs(stood.z - exit.stand.z)).toBeLessThan(0.05);
  const outward = yawToFace(exit.stand, exit.look);
  expect(Math.abs(stood.yaw - outward)).toBeLessThan(0.05);
});
