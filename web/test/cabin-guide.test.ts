import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { shelfStand, tableLook, tableStand } from "../src/hall-frame.ts";
import { RAVEN_XZ, SCROLL_XZ, TABLE_RADIUS } from "../src/table-layout.ts";
import {
  GUIDE_STEPS,
  guideStorageKey,
  guideView,
  guideWalk,
  markGuideDone,
  readGuide,
  type GuideStore,
} from "../src/cabin-guide.ts";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");

/**
 * True when a desk stand is outside the table top, so the traveler is not standing in the wood.
 */
function clearOfTable(stand: { x: number; z: number }): boolean {
  return Math.hypot(stand.x, stand.z) > TABLE_RADIUS;
}

/**
 * A store that keeps values in a map, so the tour can be tested without a browser.
 */
function memory(): GuideStore {
  const kept = new Map<string, string>();
  return {
    /**
     * Read one stored tour value.
     *
     * `key` is the storage key. Returns the kept string, or null when
     * that key has not been written. Does not change the map.
     */
    getItem: (key) => kept.get(key) ?? null,
    /**
     * Write one tour value into the map.
     *
     * `key` is the storage key and `value` is the string to keep.
     * Returns nothing. Side effects: stores the value, replacing any
     * earlier write for that key.
     */
    setItem: (key, value) => {
      kept.set(key, value);
    },
  };
}

/**
 * Each guide step names its cabin place, out-of-range indexes clamp, and the step words stay the same.
 */
test("each guide step names the cabin place it describes, and the words stay the same", () => {
  assert.deepEqual(
    GUIDE_STEPS.map((step) => step.place),
    ["write", "seal", "shelf", "friends", "raven"],
  );
  assert.equal(guideView(0).place, "write");
  assert.equal(guideView(1).place, "seal");
  assert.equal(guideView(3).place, "friends");
  assert.equal(guideView(4).place, "raven");
  // Indexes past either end clamp to the first or last step.
  assert.equal(guideView(-1).place, "write");
  assert.equal(guideView(99).place, "raven");
  assert.equal(GUIDE_STEPS[0]?.body, "Write the title and the words.");
  assert.equal(GUIDE_STEPS[1]?.body, "Seal rolls the scroll and stamps the wax.");
  assert.equal(GUIDE_STEPS[2]?.body, "Move to shelf puts it in a cubby. Click the cubby to take it back.");
  assert.equal(GUIDE_STEPS[3]?.body, "Friends keeps your id and the people you write to.");
  assert.equal(GUIDE_STEPS[4]?.body, "Send by raven carries the sealed scroll to a friend.");
});

/**
 * The tour walks write, seal, shelf, friends, and raven, and the page has Skip, Next, and Done.
 */
test("the cabin guide walks write, seal, the shelf, friends, and the raven", () => {
  assert.deepEqual(
    GUIDE_STEPS.map((step) => step.title),
    ["Write", "Seal", "Shelf", "Friends", "Send by raven"],
  );
  assert.equal(guideView(0).nextLabel, "Next");
  assert.equal(guideView(0).count, "1 of 5");
  assert.equal(guideView(0).last, false);
  assert.equal(guideView(1).title, "Seal");
  assert.equal(guideView(4).title, "Send by raven");
  assert.equal(guideView(4).nextLabel, "Done");
  assert.equal(guideView(4).last, true);
  assert.equal(guideView(99).title, "Send by raven");
  assert.match(html, /id="cabin-guide"/);
  assert.match(html, /id="cabin-guide-skip"[^>]*>Skip</);
  assert.match(html, /id="cabin-guide-next"[^>]*>Next</);
});

/**
 * Marking the tour done is stored per library, so another library still sees a new tour.
 */
test("a library that has seen the tour stays done, and another library has not", () => {
  const store = memory();
  const mine = "abcd-efgh-ijkl-mnop";
  assert.equal(readGuide(store, mine), "new");
  markGuideDone(store, mine);
  assert.equal(readGuide(store, mine), "done");
  assert.equal(store.getItem(guideStorageKey(mine)), "done");
  assert.equal(readGuide(store, "other"), "new");
});

/**
 * A store that throws still lets the page open, and a failed write does not throw.
 */
test("a store that refuses the write still lets the page open", () => {
  const broken: GuideStore = {
    /**
     * Refuse every tour read, the way private browsing can refuse storage.
     *
     * Takes the storage key and ignores it. Throws instead of returning
     * a value. Does not write anything.
     */
    getItem() {
      throw new Error("refused");
    },
    /**
     * Refuse every tour write, the way private browsing can refuse storage.
     *
     * Takes the storage key and value and ignores them. Throws instead
     * of storing. Does not change any kept tour state.
     */
    setItem() {
      throw new Error("refused");
    },
  };
  // Private browsing can refuse storage; the tour must still treat that as new.
  assert.equal(readGuide(broken, "mine"), "new");
  assert.doesNotThrow(() => markGuideDone(broken, "mine"));
});

/**
 * Each step stands at the cabin place it describes, and seal and raven stands stay clear of the table.
 */
test("each step stands where that part of the cabin is", () => {
  const write = guideWalk("write");
  const seal = guideWalk("seal");
  const shelf = guideWalk("shelf");
  const friends = guideWalk("friends");
  const raven = guideWalk("raven");

  assert.equal(write.view, "table");
  assert.equal(write.frame, "desk");
  assert.equal(write.stand.x, tableStand.x);
  assert.equal(write.stand.z, tableStand.z);
  assert.equal(write.look.x, tableLook.x);
  assert.equal(write.look.z, tableLook.z);

  assert.equal(seal.view, "table");
  assert.equal(seal.frame, "desk");
  assert.equal(seal.look.x, SCROLL_XZ.x);
  assert.equal(seal.look.z, SCROLL_XZ.z);
  assert.ok(clearOfTable(seal.stand));
  assert.notDeepEqual(seal.stand, write.stand);

  assert.equal(shelf.view, "shelf");
  assert.equal(shelf.frame, "room");
  assert.equal(shelf.stand.x, shelfStand.x);
  assert.equal(shelf.stand.z, shelfStand.z);

  assert.equal(friends.view, "start");
  assert.equal(friends.frame, "room");

  assert.equal(raven.view, "table");
  assert.equal(raven.frame, "desk");
  assert.equal(raven.look.x, RAVEN_XZ.x);
  assert.equal(raven.look.z, RAVEN_XZ.z);
  assert.ok(clearOfTable(raven.stand));
  assert.notDeepEqual(raven.stand, write.stand);
  assert.notDeepEqual(raven.look, seal.look);
});

/**
 * From the patio the guide returns through the glass doors, and from the front it uses the door entry.
 */
test("the cabin guide returns from the patio through the glass doors", () => {
  const show = hall.slice(hall.indexOf("async function showGuide"), hall.indexOf("function cancelGuide"));
  const patioAt = show.indexOf("sideOutside && !frontOutside");
  assert.ok(patioAt >= 0, "the patio has its own return");
  const patio = show.slice(patioAt, show.indexOf("playDoorEntry"));
  assert.match(patio, /patioWalk\(\)/);
  assert.match(patio, /waitForGlassOpen/);
  assert.match(patio, /beginWalk\(exit\.via\.x, exit\.via\.z, restPoint\.x, restPoint\.z\)/);
  assert.match(patio, /beginWalk\(restPoint\.x, restPoint\.z, standLook\.x, standLook\.z\)/);
  // The patio return must not replay the front-door entry.
  assert.doesNotMatch(patio, /playDoorEntry/);
  const frontAt = show.indexOf("frontOutside");
  assert.ok(frontAt >= 0);
  assert.match(show.slice(frontAt), /playDoorEntry/);
});

/**
 * Showing a step keeps a walking lens until the feet arrive, then switches to the destination framing.
 */
test("the cabin guide keeps a walking lens until the feet arrive", () => {
  const show = hall.slice(hall.indexOf("async function showGuide"), hall.indexOf("function cancelGuide"));
  const dest = show.slice(show.indexOf("const walk = guideWalk(place)"));
  const walkAt = dest.indexOf("beginWalk(");
  const before = dest.slice(0, walkAt);
  const after = dest.slice(walkAt);
  const viewAt = before.indexOf("setView(walk.view)");
  const standAt = before.indexOf('shot = "stand"');
  assert.ok(viewAt >= 0 && standAt > viewAt, "the standing lens replaces the destination framing");
  assert.match(after, /shot = "shelf"/);
  assert.match(after, /shot = "table"/);
});

/**
 * Showing a step walks there, the friends step opens that list, finishing hides the list, and the bedroom door stays inert.
 */
test("showing a step walks there, and the friends step opens that list", () => {
  const paint = main.slice(main.indexOf("function paintCabinGuide"), main.indexOf("function showGuidePlace"));
  assert.match(paint, /showGuidePlace\(view\.place\)/);
  const show = main.slice(main.indexOf("function showGuidePlace"), main.indexOf("function beginCabinGuide"));
  assert.match(show, /place === "friends"/);
  assert.match(show, /friendsPanel\.hidden = false/);
  assert.match(show, /hall\.showGuide\(place\)/);
  const finish = main.slice(main.indexOf("function finishCabinGuide"), main.indexOf("function advanceCabinGuide"));
  assert.match(finish, /hall\.cancelGuide\(\)/);
  assert.match(finish, /friendsPanel\.hidden = true/);
  assert.match(hall, /async function showGuide\(place: GuidePlace\)/);
  assert.match(hall, /guideWalk\(place\)/);
  assert.match(hall, /function cancelGuide\(\)/);
  const bedroom = hall.slice(hall.indexOf('kind === "bedroom"'), hall.indexOf('kind === "bedroom"') + 80);
  assert.match(bedroom, /return;/);
});

/**
 * Only creating a library starts the tour; sign-in and a saved session do not start it again.
 */
test("only a new library starts the tour, and a later visit does not start it again", () => {
  const create = main.slice(main.indexOf("async function createDesk"), main.indexOf("async function startFromOutline"));
  assert.match(create, /beginCabinGuide\(keys\.publicId\)/);
  const sign = main.slice(main.indexOf("async function signIn"), main.indexOf("async function readError"));
  assert.doesNotMatch(sign, /beginCabinGuide/);
  const saved = main.slice(main.indexOf("function showSavedSession"), main.indexOf("async function paintOwnedDrafts"));
  assert.doesNotMatch(saved, /beginCabinGuide/);
});
