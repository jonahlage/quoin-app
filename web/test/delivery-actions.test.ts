import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { holdActions } from "../src/delivery-actions.ts";

/**
 * A read-only delivery can be stored or deleted, and cannot be edited, restyled, or sent back.
 */
test("a read-only delivery can be stored or deleted, and has no fonts", () => {
  assert.deepEqual(holdActions({ permission: "read", owner: false, edited: false, inCabin: true }), {
    store: true,
    delete: true,
    edit: false,
    fonts: false,
    sendBack: false,
  });
});

/**
 * An additions delivery can be stored or edited, and send-back appears only after an edit.
 */
test("an editable delivery is stored or edited, and sends back only after an edit", () => {
  assert.deepEqual(holdActions({ permission: "append", owner: false, edited: false, inCabin: true }), {
    store: true,
    delete: false,
    edit: true,
    fonts: true,
    sendBack: false,
  });
  // Send-back is the reply after the friend has added a section.
  assert.equal(holdActions({ permission: "edit", owner: false, edited: true, inCabin: true }).sendBack, true);
});

/**
 * Only the owner can delete a scroll, and only while it is still in their cabin; arrival hides the parcel.
 */
test("only the owner can delete their scroll, and only while it is in their cabin", () => {
  assert.equal(holdActions({ permission: "read", owner: true, edited: false, inCabin: true }).delete, true);
  // Once the scroll has left the cabin, even the owner cannot delete it from here.
  assert.equal(holdActions({ permission: "append", owner: true, edited: false, inCabin: false }).delete, false);
  assert.equal(holdActions({ permission: "read", owner: false, edited: false, inCabin: false }).delete, false);
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  assert.match(main, /placeSealed\(/);
  assert.match(main, /onBreakSeal/);
  assert.match(hall, /sealKnife/);
  const arrive = hall.slice(hall.indexOf("function applyArrive"), hall.indexOf("function takeScroll"));
  // The parcel stays hidden; attaching it would show a second scroll in the room.
  assert.doesNotMatch(arrive, /scene\.attach\(parcel\)/);
  assert.match(arrive, /hideParcel\(\)/);
  const writing = hall.slice(hall.indexOf("function setWriting"), hall.indexOf("function setInk"));
  assert.match(writing, /!openScroll\.sealed && !deliveryWaiting/);
  assert.match(main, /holdActions\(/);
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(css, /body\[data-scroll="1"\] \.chrome \[data-when="scroll"\]:not\(\[hidden\]\)[\s\S]*display:\s*inline-flex/);
});

/**
 * An arrival looks up at the raven and does not walk the traveler across the room.
 */
test("the arrival looks up at the raven and does not walk", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const arrive = hall.slice(hall.indexOf("function applyArrive"), hall.indexOf("function takeScroll"));
  assert.match(arrive, /gazePitch/);
  assert.doesNotMatch(arrive, /beginWalk|walkToTable|windowStand/);
  const flight = hall.slice(hall.indexOf("async function arrive"), hall.indexOf("function emptyAnchor"));
  assert.match(flight, /gazePitch = null/);
});

/**
 * A raven arrival keeps the room lens; there is no separate raven camera shot.
 */
test("a raven arrival keeps the room lens", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const flight = hall.slice(hall.indexOf("async function arrive"), hall.indexOf("function emptyAnchor"));
  assert.match(flight, /beginTimed\("arrive"/);
  assert.doesNotMatch(flight, /shot = "raven"/);
  const eyes = hall.slice(hall.indexOf("function eyeFor"), hall.indexOf("function fovFor"));
  const lens = hall.slice(hall.indexOf("function fovFor"), hall.indexOf("function gatherHandmadeRoom"));
  assert.doesNotMatch(eyes, /shot === "raven"/);
  assert.doesNotMatch(lens, /shot === "raven"/);
});
