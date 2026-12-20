import { expect, test, type Browser, type CDPSession, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const shots = "test-results/e2e-shots";
mkdirSync(shots, { recursive: true });

type Credential = {
  credentialId: string;
  isResidentCredential: boolean;
  rpId: string;
  privateKey: string;
  userHandle: string;
  signCount: number;
};

/**
 * A virtual authenticator so this browser can create a passkey without a real device.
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

/** Keep page errors. The round trip fails if the hall throws while the two libraries exchange a scroll. */
function watchConsole(page: Page, sink: string[]): void {
  page.on("pageerror", (error) => sink.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      sink.push(message.text());
    }
  });
}

/** A fresh browser profile. Each library needs its own so the two passkeys do not share a cookie jar. */
function demoContext(browser: Browser) {
  return browser.newContext({
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5173",
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 720 },
  });
}

/** Click a button by its visible name, bringing the page forward first so a second window does not eat the click. */
async function press(page: Page, name: string, exact = false): Promise<void> {
  await page.bringToFront();
  await page.getByRole("button", { name, exact }).click({ force: true });
}

/**
 * Open the scroll the raven just set down. Several spots are tried because the
 * seal notice clears after a few seconds and a slow open can miss a single click.
 */
async function openArrived(page: Page): Promise<void> {
  await page.bringToFront();
  const arrival = page.locator("#raven-arrival");
  await expect(arrival).toBeVisible();
  await arrival.click({ force: true });
  await expect(arrival).toBeHidden();
  const hall = page.locator("#hall-view");
  const box = await hall.boundingBox();
  if (!box) {
    throw new Error("the hall is not on screen");
  }

  // "The seal is broken." clears after a few seconds. A slow open can show the
  // letter and clear that notice before a single sample of the toast sees it.
  const letter = page.locator("#volume:not([hidden]) #title");
  const spots = [[0.5, 0.55], [0.5, 0.48], [0.46, 0.62], [0.54, 0.58], [0.5, 0.7]];
  for (const [x, y] of spots) {
    await hall.click({ position: { x: box.width * x, y: box.height * y } });
    const opened = await letter.waitFor({ state: "visible", timeout: 20_000 }).then(() => true, () => false);
    if (opened) {
      return;
    }
  }
  await expect(letter).toBeVisible();
}

/** Choose the permission that lets the friend add to the letter. */
async function editDelivery(page: Page): Promise<void> {
  await page.locator("#delivery-edit").click({ force: true });
}

/**
 * Create a traveler and keep the recovery phrase. The later restore types that phrase back in.
 */
async function newLibrary(page: Page): Promise<{ phrase: string; publicId: string }> {
  await page.goto("/");
  await press(page, "New Traveler");
  // The passkey and the twelve words share the thread with the hall, so they can
  // take longer than a quiet page.
  await expect(page.locator("#backup-words")).toBeVisible({ timeout: 90_000 });
  const phrase = (await page.locator("#backup-words").innerText()).trim();
  expect(phrase.split(/\s+/)).toHaveLength(12);
  await press(page, "I've written these down");
  await expect(page.locator("#enter-hall")).toBeVisible();
  await press(page, "Enter", true);
  await press(page, "Friends", true);
  const publicId = (await page.locator("#friends-public-id").innerText()).trim();
  expect(publicId).toMatch(/^[0-9a-z]{4}(-[0-9a-z]{4}){3}$/);
  await press(page, "Friends", true);
  return { phrase, publicId };
}

/**
 * Add a friend by public id. When a note is given, the list must show both, so a silent add does not count.
 */
async function addFriend(page: Page, publicId: string, note = ""): Promise<void> {
  await press(page, "Friends", true);
  await page.locator("#friend-id").fill(publicId);
  if (note.length > 0) {
    await page.locator("#friend-note").fill(note);
  }
  await page.locator("#add-friend").click({ force: true });
  await expect(page.locator("#desk-state")).toContainText("Added");
  if (note.length > 0) {
    await expect(page.locator("#friend-list")).toContainText(publicId);
    await expect(page.locator("#friend-list")).toContainText(note);
  }
}

/**
 * Open the writing if it is not up, then fill the title and the paragraph the seal will freeze.
 * An empty shelf has no roll to take, so the blank-scroll control starts one.
 */
async function writeScroll(page: Page, title: string, body: string): Promise<void> {
  const titleField = page.locator("#title");
  if (!(await titleField.isVisible())) {
    const onShelf = page.locator(".shelf-scroll");
    if (await onShelf.count() > 0) {
      await onShelf.first().evaluate((button: HTMLButtonElement) => button.click());
    } else {
      await page.locator("#new-scroll").evaluate((button: HTMLButtonElement) => button.click());
    }
    await expect(titleField).toBeVisible({ timeout: 30_000 });
  }
  await titleField.fill(title, { force: true });
  await page.locator("#paragraph").fill(body, { force: true });
  await expect(page.locator("#scroll-read")).toContainText(body);
}

/**
 * Two libraries add each other, send one scroll back and forth with additions, and the owner's twelve words restore that scroll in a fresh browser.
 */
test("two libraries exchange one scroll and the phrase restores it", async ({ browser }) => {
  // The hall and the backup share one thread, so the exchange needs longer than the usual limit.
  test.setTimeout(1_200_000);
  const errors: string[] = [];
  const ownerContext = await demoContext(browser);
  const friendContext = await demoContext(browser);
  const owner = await ownerContext.newPage();
  const friend = await friendContext.newPage();
  watchConsole(owner, errors);
  watchConsole(friend, errors);
  const ownerAuth = await authenticator(owner);
  await authenticator(friend);

  const library = await newLibrary(owner);
  await owner.screenshot({ path: shots + "/01-owner-library.png" });
  const other = await newLibrary(friend);
  await addFriend(owner, other.publicId, "Dave");
  await expect(owner.locator("#friends-public-id")).toHaveText(library.publicId);
  await addFriend(friend, library.publicId);
  await owner.screenshot({ path: shots + "/02-friends.png" });

  await writeScroll(owner, "Night river", "The river is loud.");
  await expect(owner.getByRole("button", { name: "Friends", exact: true })).toBeVisible();
  await expect(owner.getByRole("button", { name: "Seal", exact: true })).toBeVisible();
  await expect(owner.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  await press(owner, "Seal", true);
  await expect(owner.locator("#name-panel")).toBeVisible();
  await expect(owner.locator("#scroll-name")).toHaveValue("Night river");
  await press(owner, "Save", true);
  await press(owner, "Send by raven");
  await expect(owner.locator("#send-panel")).toBeVisible();
  await expect(owner.locator('input[name="permission"][value="edit"]')).toHaveCount(0);
  await owner.locator('input[name="permission"][value="append"]').check({ force: true });
  await owner.locator("#friend-picks button", { hasText: "Dave" }).click({ force: true });
  await owner.screenshot({ path: shots + "/03-seal-send.png" });
  await press(owner, "Send by raven");
  await expect(owner.locator("#desk-state")).toContainText("delivering your Night river scroll");
  await expect(owner.getByRole("button", { name: "Move to shelf", exact: true })).toBeHidden();
  await expect(owner.locator("#new-scroll")).toBeVisible();
  await expect(friend.locator("#raven-arrival")).toBeVisible();
  await friend.screenshot({ path: shots + "/04-arrival.png" });
  await openArrived(friend);
  await expect(friend.locator("#scroll-read")).toContainText("The river is loud.");
  await editDelivery(friend);
  await friend.locator("#paragraph").fill("I heard it too.", { force: true });
  await expect(friend.locator("#scroll-read")).toContainText("I heard it too.");
  await friend.screenshot({ path: shots + "/05-friend-added.png" });
  await press(friend, "Send it back");
  await expect(friend.locator("#desk-state")).toContainText(/way back|sent/i);
  await expect(owner.locator("#raven-arrival")).toBeVisible();
  await openArrived(owner);
  await expect(owner.locator("#scroll-read")).toContainText("I heard it too.");
  await editDelivery(owner);
  await owner.locator("#paragraph").fill("And the owl.", { force: true });
  await expect(owner.locator("#send-back")).toBeVisible();
  await press(owner, "Send to friend");
  await expect(owner.locator("#desk-state")).toContainText(/friend|way/i);
  await expect(friend.locator("#raven-arrival")).toBeVisible();
  await openArrived(friend);
  await expect(friend.locator("#scroll-read")).toContainText("And the owl.");
  await editDelivery(friend);
  await friend.locator("#paragraph").fill("Then the frost.", { force: true });
  await press(friend, "Send it back");
  await expect(friend.locator("#desk-state")).toContainText(/way back|sent/i);
  await press(owner, "Friends", true);
  await owner.locator("#friend-list button", { hasText: "Dave" }).click({ force: true });
  await expect(owner.locator("#desk-state")).toContainText("Removed Dave");
  await expect(owner.locator("#friend-list")).not.toContainText("Dave");

  const saved = await ownerAuth.client.send("WebAuthn.getCredentials", {
    authenticatorId: ownerAuth.id,
  }) as { credentials: Credential[] };
  expect(saved.credentials.length).toBeGreaterThan(0);

  const freshContext = await demoContext(browser);
  const fresh = await freshContext.newPage();
  watchConsole(fresh, errors);
  const freshAuth = await authenticator(fresh);
  await freshAuth.client.send("WebAuthn.addCredential", {
    authenticatorId: freshAuth.id,
    credential: saved.credentials[0],
  });
  await fresh.goto("/");
  await expect(fresh.getByRole("button", { name: "New Traveler" })).toBeVisible();
  await expect(fresh.locator("#desk-state")).not.toContainText(/create a library|front door/i);
  await press(fresh, "Sign in");
  await expect(fresh.getByRole("button", { name: "Recover Cabin", exact: true })).toBeVisible();
  await press(fresh, "Recover Cabin", true);
  await expect(fresh.locator("#restore-phrase")).toBeVisible();
  await fresh.locator("#restore-phrase").fill(library.phrase);
  await press(fresh, "Restore with words", true);
  // Sign-in says "Signed in." and then the twelve words open the backup.
  // That step is slow. An error replaces the status; "Signed in." does not.
  await expect.poll(async () => {
    const toast = ((await fresh.locator("#desk-state").textContent()) ?? "").toLowerCase();
    if (toast.includes("unlocked")) {
      return "unlocked";
    }
    if (/did not open|different library|no backup|was not accepted|something went wrong|could not/.test(toast)) {
      return toast;
    }
    return "";
  }, { timeout: 180_000 }).toBe("unlocked");
  await expect(fresh.getByRole("button", { name: "Recover Cabin", exact: true })).toBeHidden();
  await press(fresh, "Enter", true);
  await expect(fresh.locator("#raven-arrival")).toBeVisible();
  await openArrived(fresh);
  const read = fresh.locator("#scroll-read");
  await expect(read).toContainText("The river is loud.");
  await expect(read).toContainText("I heard it too.");
  await expect(read).toContainText("And the owl.");
  await expect(read).toContainText("Then the frost.");
  await fresh.screenshot({ path: shots + "/06-restored.png" });

  const unexpected = errors.filter((line) => !/favicon|WebGL|THREE\.|gpu|Failed to load resource/i.test(line));
  expect(unexpected, unexpected.join("\n")).toEqual([]);
  await ownerContext.close();
  await friendContext.close();
  await freshContext.close();
});
