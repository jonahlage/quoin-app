import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { hideBack, insideWalks, tableIgnores } from "../src/stance-chrome.ts";

/**
 * Back is hidden at the gate and at the interior stand, where there is nowhere further back to go.
 */
test("Back is hidden at the gate and the interior stand", () => {
  assert.equal(hideBack("gate", false), true);
  assert.equal(hideBack("start", false), true);
});

/**
 * Back is shown on the shelf, the table, the porch, and the page.
 */
test("Back is shown on the shelf, the table, the porch, and the page", () => {
  assert.equal(hideBack("shelf", false), false);
  assert.equal(hideBack("table", false), false);
  assert.equal(hideBack("window", false), false);
  assert.equal(hideBack("page", false), false);
});

/**
 * At the table, clicks on the shelf, porch, door, and table itself are ignored; coins, mug, raven, scroll, and blank stay live.
 */
test("the table only accepts what is on the table", () => {
  assert.equal(tableIgnores("shelf"), true);
  assert.equal(tableIgnores("window"), true);
  assert.equal(tableIgnores("door"), true);
  assert.equal(tableIgnores("table"), true);
  assert.equal(tableIgnores("coin"), false);
  assert.equal(tableIgnores("mug"), false);
  assert.equal(tableIgnores("raven"), false);
  assert.equal(tableIgnores("scroll"), false);
  assert.equal(tableIgnores("blank"), false);
});

/**
 * Only the interior stand can walk to the shelf, the table, and the patio; other stances cannot.
 */
test("only the interior stand walks to the shelf, the table, and the patio", () => {
  assert.deepEqual(insideWalks("start"), { shelf: true, table: true, patio: true });
  assert.deepEqual(insideWalks("shelf"), { shelf: false, table: false, patio: false });
  assert.deepEqual(insideWalks("table"), { shelf: false, table: false, patio: false });
  assert.deepEqual(insideWalks("window"), { shelf: false, table: false, patio: false });
  assert.deepEqual(insideWalks("page"), { shelf: false, table: false, patio: false });
  assert.deepEqual(insideWalks("gate"), { shelf: false, table: false, patio: false });
});

/**
 * From inside, the front door is not a click target and act() does not send the traveler to the gate.
 */
test("the front door is not a click from inside", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const picks = hall.slice(hall.indexOf("function refreshPickables"), hall.indexOf("function paintCubbyHover"));
  assert.match(picks, /insideWalks/);
  assert.doesNotMatch(picks, /frontDoor/);
  const act = hall.slice(hall.indexOf("function act("), hall.indexOf("function glide("));
  const inside = act.slice(act.indexOf('view === "page"'));
  assert.doesNotMatch(inside, /goGate/);
});

/**
 * Choosing a cubby keeps Back on the table and the shelf, and still hides it at the gate.
 */
test("choosing a cubby keeps Back, including on the table", () => {
  assert.equal(hideBack("table", true), false);
  assert.equal(hideBack("shelf", true), false);
  assert.equal(hideBack("gate", true), true);
});
