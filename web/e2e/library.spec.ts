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

/**
 * Sign in hides New Traveler, Recover Cabin opens the twelve words, and Escape or Back returns to the start buttons.
 */
test("Sign in can return to New Traveler", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#new-desk")).toBeVisible();
  await page.locator("#open-sign-in").click({ force: true });
  await expect(page.locator("#new-desk")).toBeHidden();
  await expect(page.locator("#sign-in")).toBeFocused();
  await page.locator("#recover-cabin").click({ force: true });
  await expect(page.locator("#restore-phrase")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#new-desk")).toBeVisible();
  await expect(page.locator("#open-sign-in")).toBeFocused();
  await expect(page.locator("#sign-in-panel")).toBeHidden();
  await page.locator("#open-sign-in").click({ force: true });
  await page.locator("#recover-cabin").click({ force: true });
  await page.locator("#sign-in-back").click({ force: true });
  await expect(page.locator("#new-desk")).toBeVisible();
  await expect(page.locator("#restore-phrase")).toBeHidden();
  await expect(page.locator("#open-sign-in")).toBeFocused();
});

/**
 * New Traveler and Seal share the cabin label style: Barlow, uppercase, and the same padding, with an 8px gap between the gate choices.
 */
test("the front door buttons use the cabin label style", async ({ page }) => {
  await page.goto("/");
  const door = page.locator("#new-desk");
  await expect(door).toBeVisible();
  const style = await door.evaluate((el) => {
    const computed = getComputedStyle(el);
    return {
      family: computed.fontFamily,
      transform: computed.textTransform,
      padding: computed.padding,
    };
  });
  expect(style.family.toLowerCase()).toContain("barlow");
  expect(style.transform).toBe("uppercase");
  expect(style.padding).toBe("6px 12px");
  const seal = await page.locator("#seal").evaluate((el) => {
    const computed = getComputedStyle(el);
    return {
      family: computed.fontFamily,
      transform: computed.textTransform,
      padding: computed.padding,
    };
  });
  expect(seal).toEqual(style);
  const gap = await page.locator(".gate-choices").evaluate((el) => getComputedStyle(el).gap);
  expect(gap === "8px" || gap === "8px 8px").toBe(true);
});

/**
 * The cabin page has Seal and Send by raven, and does not keep the old send, revoke, or copy-proof buttons. A page error fails the test.
 */
test("spare send, link, and copy buttons are not on the cabin", async ({ page }) => {
  const errors: string[] = [];
  /** Keep each page error so a throw on the cabin page fails the test. */
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("#new-desk")).toBeVisible();
  await expect(page.locator("#send-friend")).toHaveCount(0);
  await expect(page.locator("#revoke")).toHaveCount(0);
  await expect(page.locator("#copy-proof")).toHaveCount(0);
  await expect(page.locator("#seal")).toHaveCount(1);
  await expect(page.locator("#send-raven")).toHaveCount(1);
  expect(errors, errors.join("\n")).toEqual([]);
});

/**
 * After the backup words, the cabin guide opens on Write, Skip marks it done, and a reload does not show it again.
 */
test("a new library shows the cabin guide once, and skip keeps it finished", async ({ page }) => {
  await authenticator(page);
  await page.goto("/");
  await press(page, "New Traveler");
  await expect(page.locator("#backup-words")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#cabin-guide")).toBeHidden();
  await press(page, "I've written these down");
  await expect(page.locator("#cabin-guide")).toBeVisible();
  await expect(page.locator("#cabin-guide-step")).toHaveText("Write");
  await expect(page.locator("#cabin-guide-count")).toHaveText("1 of 5");
  await press(page, "Next");
  await expect(page.locator("#cabin-guide-step")).toHaveText("Seal");
  await press(page, "Skip");
  await expect(page.locator("#cabin-guide")).toBeHidden();
  // Skip writes "done" under this library's quoin-guide key, so a reload can prove the tour stays finished.
  const remembered = await page.evaluate(() => {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith("quoin-guide:"))
      .map((key) => localStorage.getItem(key));
  });
  expect(remembered).toEqual(["done"]);
  await page.reload();
  await expect(page.locator("#new-desk")).toBeVisible();
  await expect(page.locator("#cabin-guide")).toBeHidden();
});

/**
 * The visitor's floor position, as the hall writes it on the page.
 */
async function feet(page: Page): Promise<{ x: string | null; z: string | null }> {
  const body = page.locator("body");
  return {
    x: await body.getAttribute("data-feet-x"),
    z: await body.getAttribute("data-feet-z"),
  };
}

/**
 * Each guide step names the work, walks the visitor to that stand, and Done hides the guide.
 */
test("the cabin guide walks the view to each step", async ({ page }) => {
  await authenticator(page);
  await page.goto("/");
  await press(page, "New Traveler");
  await expect(page.locator("#backup-words")).toBeVisible({ timeout: 30_000 });
  await press(page, "I've written these down");
  await expect(page.locator("#cabin-guide-body")).toHaveText("Write the title and the words.");
  // Write stands at the writing table.
  await expect.poll(async () => feet(page), { timeout: 30_000 }).toEqual({ x: "0.00", z: "1.38" });
  await expect(page.locator("body")).toHaveAttribute("data-place", "table");

  await press(page, "Next");
  await expect(page.locator("#cabin-guide-step")).toHaveText("Seal");
  await expect(page.locator("#cabin-guide-body")).toHaveText("Seal rolls the scroll and stamps the wax.");
  // Seal steps in from the chair, still clear of the table, looking down at the wax.
  await expect.poll(async () => feet(page)).toEqual({ x: "0.55", z: "1.22" });

  await press(page, "Next");
  await expect(page.locator("#cabin-guide-step")).toHaveText("Shelf");
  await expect(page.locator("#cabin-guide-body")).toHaveText("Move to shelf puts it in a cubby. Click the cubby to take it back.");
  // Shelf stands in front of the rack, clear of the chair and the table.
  await expect.poll(async () => feet(page)).toEqual({ x: "-1.50", z: "-0.05" });
  await expect(page.locator("body")).toHaveAttribute("data-place", "shelf");

  await press(page, "Next");
  await expect(page.locator("#cabin-guide-step")).toHaveText("Friends");
  await expect(page.locator("#cabin-guide-body")).toHaveText("Friends keeps your id and the people you write to.");
  await expect(page.locator("#friends-panel")).toBeVisible();
  // Friends returns to the start stand so that list can open.
  await expect.poll(async () => feet(page)).toEqual({ x: "0.05", z: "2.55" });
  await expect(page.locator("body")).toHaveAttribute("data-place", "start");

  await press(page, "Next");
  await expect(page.locator("#cabin-guide-step")).toHaveText("Send by raven");
  await expect(page.locator("#cabin-guide-body")).toHaveText("Send by raven carries the sealed scroll to a friend.");
  await expect(page.locator("#friends-panel")).toBeHidden();
  // Send by raven stands near the chair, turned toward the bird on the far left of the table.
  await expect.poll(async () => feet(page)).toEqual({ x: "0.15", z: "1.32" });
  await expect(page.locator("body")).toHaveAttribute("data-place", "table");

  await press(page, "Done");
  await expect(page.locator("#cabin-guide")).toBeHidden();
});

/**
 * A new library can be created on a database opened from an older build. The shelf stays empty, and creating the library does not post a draft.
 */
test("a new library can be created against a database opened from an older build", async ({ page }) => {
  await authenticator(page);
  const postedDrafts: string[] = [];
  /** Record each draft post so creating a library can be shown not to write a scroll. */
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/drafts") {
      postedDrafts.push(request.url());
    }
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New Traveler" })).toBeVisible();
  await expect(page.locator("#desk-state")).not.toContainText(/create a library|front door/i);
  await newLibrary(page);
  // Creating a library must not write a starter scroll, even on a database opened from an older build.
  expect(postedDrafts).toEqual([]);
  await expect(page.locator(".shelf-scroll")).toHaveCount(0);
  await expect(page.locator("#desk-state")).not.toContainText("A new scroll is ready");
});

/**
 * A new library says it has no scroll, and that line leaves once the first scroll is opened.
 */
test("the empty-shelf line leaves when the first scroll is placed", async ({ page }) => {
  await authenticator(page);
  await page.goto("/");
  await newLibrary(page);
  await expect(page.locator("#desk-state")).toContainText("This library has no scroll.");
  await page.locator("#new-scroll").evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator("#title")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#desk-state")).not.toContainText("no scroll");
});

/**
 * A second library gets a new public id, page load does not register the first key, and signing in with the first passkey still asks for the twelve words.
 */
test("a second library keeps the first key and does not register it on page load", async ({ page }) => {
  const auth = await authenticator(page);
  await page.goto("/");
  const first = await newLibrary(page);
  const saved = await auth.client.send("WebAuthn.getCredentials", {
    authenticatorId: auth.id,
  }) as { credentials: Credential[] };
  expect(saved.credentials.length).toBeGreaterThan(0);

  const identityPuts: string[] = [];
  /** Record identity puts so a page load can be shown not to register the saved key. */
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().includes("/identity") && !request.url().includes("/identity/")) {
      identityPuts.push(request.url());
    }
  });
  // Drop the desk cookie so the next load is a fresh visit with the first passkey still on the device.
  await page.context().clearCookies();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New Traveler" })).toBeVisible();
  await expect(page.locator("#desk-state")).not.toContainText(/create a library|front door/i);
  expect(identityPuts).toEqual([]);

  const second = await newLibrary(page);
  expect(second).not.toBe(first);

  // Put only the first passkey back, so sign-in uses that library and not the second.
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
  await expect(page.locator("#restore-phrase")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#enter-hall")).toBeHidden();
  await expect(page.locator("#sign-out")).toBeVisible();
  await expect(page.locator("#desk-state")).toContainText("Signed in");
  await expect(page.locator("#desk-state")).toContainText("twelve words");
  await expect(page.locator("#desk-state")).not.toContainText("no longer has");
  await expect(page.locator("#friends-public-id")).toHaveText(first);
  expect(auth.id.length).toBeGreaterThan(0);
});

/**
 * A desk cookie shows Sign out on the start screen and does not walk into the cabin. Sign out returns the start buttons.
 */
test("a saved session stays on the start screen until sign out", async ({ page }) => {
  const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5173";
  // A 43-character desk cookie is enough for the start screen to treat the visit as signed in.
  await page.context().addCookies([{
    name: "quoin_desk",
    value: "A".repeat(43),
    url: base,
  }]);
  await page.goto("/");
  await expect(page.locator("#sign-out")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-place", "gate");
  // A saved session used to walk in after a short pause. The wait is long enough to catch that.
  await page.waitForTimeout(1200);
  await expect(page.locator("body")).toHaveAttribute("data-place", "gate");
  await expect(page.locator("#hall-back")).toBeHidden();
  await page.locator("#sign-out").click({ force: true });
  await expect(page.locator("#sign-out")).toBeHidden();
  await expect(page.locator("#new-desk")).toBeVisible();
  await expect(page.locator("#open-sign-in")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-place", "gate");
});

/**
 * Back is visible on the shelf shot and on the porch shot. The porch stand is the window place.
 */
test("Back is on the shelf and the porch", async ({ page }) => {
  await page.goto("/?shot=shelf");
  await expect(page.locator("#hall-back")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-place", "shelf");
  await page.goto("/?shot=porch");
  await expect(page.locator("#hall-back")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-place", "window");
});

/**
 * A second browser with the same passkey but no local key cannot open the first library's scrolls, and the shelf stays empty.
 */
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
  // The passkey shares the thread with the hall, so the gate can take a while to settle.
  await expect(other.locator("#restore-phrase")).toBeVisible({ timeout: 90_000 });
  await expect(other.locator("#enter-hall")).toBeHidden();
  await expect(other.locator("#sign-out")).toBeVisible();
  await expect(other.locator("#desk-state")).toContainText(/twelve words/i);
  await expect(other.locator(".shelf-scroll")).toHaveCount(0);
  await expect(other.locator(".is-sealed")).toHaveCount(0);
  await home.close();
  await fresh.close();
});

/**
 * Sign-in without the vault key keeps the door shut until the twelve words restore the library and Enter opens an empty shelf.
 */
test("sign-in without the local key keeps the door shut until the twelve words", async ({ browser }) => {
  const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5173";
  const home = await browser.newContext({ baseURL: base, reducedMotion: "reduce", viewport: { width: 1280, height: 720 } });
  const page = await home.newPage();
  const auth = await authenticator(page);
  await page.goto("/");
  await press(page, "New Traveler");
  await expect(page.locator("#backup-words")).toBeVisible({ timeout: 30_000 });
  const phrase = (await page.locator("#backup-words").innerText()).trim();
  expect(phrase.split(/\s+/)).toHaveLength(12);
  await press(page, "I've written these down");
  await expect(page.locator("#enter-hall")).toBeVisible();
  await press(page, "Enter", true);
  const saved = await auth.client.send("WebAuthn.getCredentials", {
    authenticatorId: auth.id,
  }) as { credentials: Credential[] };
  expect(saved.credentials.length).toBeGreaterThan(0);

  const fresh = await browser.newContext({ baseURL: base, reducedMotion: "reduce", viewport: { width: 1280, height: 720 } });
  const other = await fresh.newPage();
  const otherAuth = await authenticator(other);
  // The second browser gets the passkey but not the vault, so sign-in cannot open the cabin yet.
  await otherAuth.client.send("WebAuthn.addCredential", {
    authenticatorId: otherAuth.id,
    credential: saved.credentials[0],
  });
  await other.goto("/");
  await expect(other.locator("#new-desk")).toBeVisible();
  await other.locator("#sign-in").evaluate((button: HTMLButtonElement) => button.click());
  await expect(other.locator("#restore-phrase")).toBeVisible({ timeout: 90_000 });
  await expect(other.locator("#enter-hall")).toBeHidden();
  await expect(other.locator("#sign-out")).toBeVisible();
  await expect(other.locator("#desk-state")).toContainText("twelve words");
  await expect(other.locator("body")).toHaveAttribute("data-place", "gate");
  await other.locator("#restore-phrase").fill(phrase);
  await press(other, "Restore with words", true);
  await expect(other.locator("#enter-hall")).toBeVisible({ timeout: 180_000 });
  await expect(other.locator("#desk-state")).toContainText(/unlocked/i);
  await expect(other.locator("#gate")).toBeHidden();
  await press(other, "Enter", true);
  await expect(other.locator("body")).toHaveAttribute("data-place", "start", { timeout: 30_000 });
  await expect(other.locator("#desk-state")).toContainText("This library has no scroll.");
  await home.close();
  await fresh.close();
});

/**
 * Reloading a signed-in library after the vault is deleted keeps the door shut and asks for the twelve words.
 */
test("a saved session without the local key keeps the door shut", async ({ page }) => {
  await authenticator(page);
  await page.goto("/");
  await newLibrary(page);
  // Drop the local key so the saved session has to ask for the twelve words.
  await page.evaluate(() => new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase("quoin-vault");
    /** Finish the wait when the vault delete succeeds. */
    request.onsuccess = () => resolve();
    /** Finish the wait even if the delete fails, so the reload can still check the shut door. */
    request.onerror = () => resolve();
    /** Finish the wait if another connection still holds the vault open. */
    request.onblocked = () => resolve();
  }));
  await page.reload();
  await expect(page.locator("#restore-phrase")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#enter-hall")).toBeHidden();
  await expect(page.locator("#sign-out")).toBeVisible();
  await expect(page.locator("#desk-state")).toContainText("twelve words");
  await expect(page.locator("body")).toHaveAttribute("data-place", "gate");
});

/**
 * The middle handwriting button selects the elegant face, and a second click leaves that face selected.
 */
test("the middle handwriting button selects that face and a second click stays there", async ({ page }) => {
  await authenticator(page);
  await page.goto("/");
  await newLibrary(page);
  await page.locator("#new-scroll").evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator("#title")).toBeVisible({ timeout: 30_000 });
  await page.locator("#paragraph").fill("The river is loud.", { force: true });
  const hall = page.locator("#hall-view");
  const box = await hall.boundingBox();
  if (!box) {
    throw new Error("the hall is not on screen");
  }

  // The scroll sits near the middle of the hall. Clicking it opens the writing so the face buttons show.
  await hall.click({ position: { x: box.width * 0.5, y: box.height * 0.55 } });
  await expect(page.locator("#face-elegant")).toBeVisible();
  const fancy = page.locator("#face-elegant");
  const spot = await fancy.boundingBox();
  if (!spot) {
    throw new Error("the middle handwriting button is not on screen");
  }

  // The click lands in the middle of the elegant button, which a later click then repeats.
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(fancy).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#face-typed")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#face-medieval")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#open-book")).toHaveClass(/face-elegant/);
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(fancy).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#face-typed")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#face-medieval")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#open-book")).toHaveClass(/face-elegant/);
});

/**
 * Opening one shelved scroll shows that scroll's words on the table, and opening the other replaces them.
 */
test("a different shelf scroll shows its own text on the table", async ({ page }) => {
  await authenticator(page);
  await page.goto("/");
  await newLibrary(page);

  /**
   * Writes one scroll and puts it on the shelf. The shelf button is the sign the save finished.
   */
  async function writeAndShelve(title: string, body: string): Promise<void> {
    await page.locator("#new-scroll").evaluate((button: HTMLButtonElement) => button.click());
    await expect(page.locator("#title")).toBeVisible({ timeout: 30_000 });
    await page.locator("#title").fill(title, { force: true });
    await page.locator("#paragraph").fill(body, { force: true });
    await expect(page.locator("#scroll-read")).toContainText(body);
    await page.locator("#to-desk").evaluate((button: HTMLButtonElement) => button.click());
    await expect(page.locator(".shelf-scroll", { hasText: title })).toHaveCount(1, { timeout: 30_000 });
  }

  await writeAndShelve("Oak", "The oak is old.");
  await writeAndShelve("River", "The river is loud.");
  await page.locator(".shelf-scroll", { hasText: "Oak" }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator("#desk-state")).toHaveText("Oak is open.", { timeout: 30_000 });
  const read = page.locator("#scroll-read");
  await expect(read).toContainText("The oak is old.", { timeout: 30_000 });
  await expect(read).not.toContainText("The river is loud.");
  await page.locator(".shelf-scroll", { hasText: "River" }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator("#desk-state")).toHaveText("River is open.", { timeout: 30_000 });
  await expect(read).toContainText("The river is loud.", { timeout: 30_000 });
  await expect(read).not.toContainText("The oak is old.");
});

/**
 * Adding a friend with an empty id says to type their public id.
 */
test("adding a friend with no id says to type one", async ({ page }) => {
  await authenticator(page);
  await page.goto("/");
  await newLibrary(page);
  await press(page, "Friends", true);
  await page.locator("#add-friend").click({ force: true });
  await expect(page.locator("#desk-state")).toHaveText("Type their public id.");
});

/**
 * Adding this library's own public id as a friend says that id is this library.
 */
test("adding this library as a friend says so", async ({ page }) => {
  await authenticator(page);
  await page.goto("/");
  await newLibrary(page);
  await press(page, "Friends", true);
  const ownId = await page.locator("#friends-public-id").innerText();
  await page.locator("#friend-id").fill(ownId);
  await page.locator("#add-friend").click({ force: true });
  await expect(page.locator("#desk-state")).toHaveText("That id is this library.");
});
