import { expect, test, type CDPSession, type Page } from "@playwright/test";

type Credential = {
  credentialId: string;
  isResidentCredential: boolean;
  rpId: string;
  privateKey: string;
  userHandle: string;
  signCount: number;
};

/**
 * A virtual authenticator so the browser can create a passkey without a real device.
 * Presence is automatic, which is what the sign-in button waits on.
 */
async function authenticator(page: Page): Promise<{ client: CDPSession; id: string }> {
  const client = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  const added = await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  }) as { authenticatorId: string };
  return { client, id: added.authenticatorId };
}

/** Click a button by its visible name. Force skips the animation that would otherwise cover it. */
async function press(page: Page, name: string, exact = false): Promise<void> {
  await page.getByRole("button", { name, exact }).click({ force: true });
}

/**
 * Create a traveler and return the public id. The phrase is confirmed so the hall can open.
 */
async function newLibrary(page: Page): Promise<string> {
  await press(page, "New Traveler");
  await expect(page.locator("#backup-words")).toBeVisible({ timeout: 30_000 });
  await press(page, "I've written these down");
  await expect(page.locator("#enter-hall")).toBeVisible();
  await press(page, "Enter", true);
  await press(page, "Friends", true);
  const publicId = (await page.locator("#friends-public-id").innerText()).trim();
  expect(publicId).toMatch(/^[0-9a-z]{4}(-[0-9a-z]{4}){3}$/);
  await press(page, "Friends", true);
  return publicId;
}

test("a new library can be created against a database opened from an older build", async ({ page }) => {
  await authenticator(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New Traveler" })).toBeVisible();
  await expect(page.locator("#desk-state")).not.toContainText(/create a library|front door/i);
  await newLibrary(page);
});

test("a second library keeps the first key and does not register it on page load", async ({ page }) => {
  const auth = await authenticator(page);
  await page.goto("/");
  const first = await newLibrary(page);
  const saved = await auth.client.send("WebAuthn.getCredentials", {
    authenticatorId: auth.id,
  }) as { credentials: Credential[] };
  expect(saved.credentials.length).toBeGreaterThan(0);

  const identityPuts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().includes("/identity") && !request.url().includes("/identity/")) {
      identityPuts.push(request.url());
    }
  });
  await page.context().clearCookies();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New Traveler" })).toBeVisible();
  await expect(page.locator("#desk-state")).not.toContainText(/create a library|front door/i);
  expect(identityPuts).toEqual([]);

  const second = await newLibrary(page);
  expect(second).not.toBe(first);

  await page.context().clearCookies();
  await auth.client.send("WebAuthn.clearCredentials", { authenticatorId: auth.id });
  await auth.client.send("WebAuthn.addCredential", {
    authenticatorId: auth.id,
    credential: saved.credentials[0],
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New Traveler" })).toBeVisible();
  await expect(page.locator("#desk-state")).not.toContainText(/create a library|front door/i);
  await page.locator("#sign-in").evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator("#enter-hall")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#desk-state")).toContainText("Signed in");
  await expect(page.locator("#desk-state")).not.toContainText("no longer has");
  await press(page, "Enter", true);
  await press(page, "Friends", true);
  await expect(page.locator("#friends-public-id")).toHaveText(first);
  expect(auth.id.length).toBeGreaterThan(0);
});

test("a saved session stays on the start screen until sign out", async ({ page }) => {
  const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5173";
  await page.context().addCookies([{
    name: "quoin_desk",
    value: "A".repeat(43),
    url: base,
  }]);
  await page.goto("/");
  await expect(page.locator("#sign-out")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-place", "gate");
  await page.waitForTimeout(1200);
  await expect(page.locator("body")).toHaveAttribute("data-place", "gate");
  await expect(page.locator("#hall-back")).toBeHidden();
  await page.locator("#sign-out").click({ force: true });
  await expect(page.locator("#sign-out")).toBeHidden();
  await expect(page.locator("#new-desk")).toBeVisible();
  await expect(page.locator("#open-sign-in")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-place", "gate");
});

test("Back is on the shelf and the porch", async ({ page }) => {
  await page.goto("/?shot=shelf");
  await expect(page.locator("#hall-back")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-place", "shelf");
  await page.goto("/?shot=porch");
  await expect(page.locator("#hall-back")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-place", "window");
});

test("a private window does not show scrolls it cannot open", async ({ browser }) => {
  const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5173";
  const home = await browser.newContext({ baseURL: base, reducedMotion: "reduce", viewport: { width: 1280, height: 720 } });
  const page = await home.newPage();
  const auth = await authenticator(page);
  await page.goto("/");
  await newLibrary(page);
  const saved = await auth.client.send("WebAuthn.getCredentials", {
    authenticatorId: auth.id,
  }) as { credentials: Credential[] };
  expect(saved.credentials.length).toBeGreaterThan(0);

  const fresh = await browser.newContext({ baseURL: base, reducedMotion: "reduce", viewport: { width: 1280, height: 720 } });
  const other = await fresh.newPage();
  const otherAuth = await authenticator(other);
  await otherAuth.client.send("WebAuthn.addCredential", {
    authenticatorId: otherAuth.id,
    credential: saved.credentials[0],
  });
  await other.goto("/");
  await expect(other.locator("#new-desk")).toBeVisible();
  await other.locator("#sign-in").evaluate((button: HTMLButtonElement) => button.click());
  await expect(other.locator("#enter-hall")).toBeVisible({ timeout: 30_000 });
  await press(other, "Enter", true);
  await expect(other.locator("#desk-state")).toContainText(/twelve words|no scroll|shelf is ready/i, { timeout: 30_000 });
  await expect(other.locator(".shelf-scroll")).toHaveCount(0);
  await expect(other.locator(".is-sealed")).toHaveCount(0);
  await home.close();
  await fresh.close();
});
