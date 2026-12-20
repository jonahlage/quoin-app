import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { blankAskLine, brushedLine, copiedLine, duplicatedLine, groundToolLine, handleLine, historyLine, keptYardLine, keysLine, lookedLine, lookAt, pastedLine, pickLine, placedLine, removedLine, scatteredLine, turnedLine, turnStepLine } from "../src/builder-notes.ts";

const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");

/**
 * Pick, place, turn, and delete each have a plain line, including the count when several pieces turn or leave.
 */
test("a pick, a place, a turn, and a delete each have a plain line", () => {
  assert.equal(pickLine("Barrel"), "Barrel is picked. Click the ground to place it.");
  assert.equal(pickLine(null), "Pick cleared.");
  assert.equal(placedLine("Barrel"), "Placed Barrel.");
  assert.equal(turnedLine(1, 90), "Turned the piece by 90°.");
  assert.equal(turnedLine(1, 15), "Turned the piece by 15°.");
  assert.equal(turnedLine(3, 90), "Turned 3 pieces by 90°.");
  assert.equal(removedLine(1), "Removed the piece.");
  assert.equal(removedLine(4), "Removed 4 pieces.");
});

/**
 * Undo and redo say whether the yard changed, and the scene posts those lines.
 */
test("undo and redo say whether the yard changed", () => {
  assert.equal(historyLine("undo", true), "Undid the last change.");
  assert.equal(historyLine("undo", false), "Nothing to undo.");
  assert.equal(historyLine("redo", true), "Redid the change.");
  assert.equal(historyLine("redo", false), "Nothing to redo.");
  assert.match(scene, /note\(historyLine\("undo"/);
  assert.match(scene, /note\(historyLine\("redo"/);
});

/**
 * Copy and paste say what happened, including when there is nothing to copy or paste.
 */
test("a copy and a paste say what happened", () => {
  assert.equal(copiedLine(0), "Nothing to copy.");
  assert.equal(copiedLine(1), "Copied the piece.");
  assert.equal(copiedLine(3), "Copied 3 pieces.");
  assert.equal(pastedLine(0), "Nothing to paste.");
  assert.equal(pastedLine(1), "Pasted the piece.");
  assert.equal(pastedLine(2), "Pasted 2 pieces.");
  assert.match(scene, /note\(copiedLine\(/);
  assert.match(scene, /note\(pastedLine\(/);
});

/**
 * Duplicate says what happened, including when there is nothing to duplicate.
 */
test("a duplicate says what happened", () => {
  assert.equal(duplicatedLine(0), "Nothing to duplicate.");
  assert.equal(duplicatedLine(1), "Duplicated the piece.");
  assert.equal(duplicatedLine(4), "Duplicated 4 pieces.");
  assert.match(scene, /note\(duplicatedLine\(/);
});

/**
 * A scatter stroke says how many pieces landed, including when none did.
 */
test("a scatter stroke says how many pieces landed", () => {
  assert.equal(scatteredLine(0), "Nothing scattered.");
  assert.equal(scatteredLine(1), "Scattered the piece.");
  assert.equal(scatteredLine(6), "Scattered 6 pieces.");
  assert.match(scene, /note\(scatteredLine\(/);
});

/**
 * Turning or deleting with nothing selected says so, and the scene posts those lines.
 */
test("turning or deleting with nothing selected says so", () => {
  assert.equal(turnedLine(0, 90), "Nothing to turn.");
  assert.equal(removedLine(0), "Nothing to remove.");
  assert.match(scene, /note\(turnedLine\(0/);
  assert.match(scene, /note\(removedLine\(0/);
});

/**
 * Look aims at the selection, then the cabin, and says when there is neither.
 */
test("look aims at the selection and says when there is none", () => {
  assert.equal(lookAt(true, true), "piece");
  assert.equal(lookAt(false, true), "cabin");
  assert.equal(lookAt(false, false), "none");
  assert.equal(lookedLine("none"), "Nothing to look at.");
  assert.equal(lookedLine("cabin"), "Looking at the cabin.");
  assert.match(scene, /lookAt\(/);
  assert.match(scene, /note\(lookedLine\(/);
});

/**
 * A ground stroke says which tool changed the yard, or that the ground stayed as it was.
 */
test("a ground stroke says which tool changed the yard", () => {
  assert.equal(brushedLine("Raise", 0), "The ground stayed as it was.");
  assert.equal(brushedLine("Raise", 1), "Raise changed the ground.");
  assert.match(scene, /note\(brushedLine\(/);
});

/**
 * Choosing handles says which set is on.
 */
test("choosing handles says which set is on", () => {
  assert.equal(handleLine("translate"), "Move handles.");
  assert.equal(handleLine("rotate"), "Rotate handles.");
  assert.equal(handleLine("scale"), "Scale handles.");
  assert.match(scene, /note\(handleLine\(/);
});

/**
 * Choosing a turn step says whether the step is 15 degrees or 90.
 */
test("choosing a turn step says which one", () => {
  assert.equal(turnStepLine(true), "Turn step is 15°.");
  assert.equal(turnStepLine(false), "Turn step is 90°.");
  const page = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  assert.match(page, /turnStepLine\(/);
});

/**
 * Asking for a blank yard says to choose.
 */
test("asking for a blank yard says to choose", () => {
  assert.equal(blankAskLine(), "Choose a blank yard.");
  const page = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  assert.match(page, /blankAskLine\(/);
});

/**
 * Escape from the blank-yard question says the yard stays.
 */
test("escape from the blank question says the yard stays", () => {
  assert.equal(keptYardLine(), "Kept this yard.");
  const page = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  // The Escape handler on the builder page is the one that keeps the yard.
  const escape = page.slice(page.indexOf('event.code === "Escape"'), page.indexOf("function clearToBlank"));
  assert.match(escape, /keptYardLine\(/);
});

/**
 * Hiding or showing the keys says which.
 */
test("hiding or showing the keys says which", () => {
  assert.equal(keysLine(false), "Keys hidden.");
  assert.equal(keysLine(true), "Keys shown.");
  assert.match(scene, /note\(keysLine\(/);
});

/**
 * Arming a ground tool says which one is ready, or that the tool is off.
 */
test("arming a ground tool says which one is ready", () => {
  assert.equal(groundToolLine("Raise"), "Raise is ready.");
  assert.equal(groundToolLine("Water"), "Water is ready.");
  assert.equal(groundToolLine(null), "The ground tool is off.");
  assert.match(scene, /note\(groundToolLine\(/);
});

/**
 * The scene posts pick, place, turn, and delete lines, and the picked tile is marked pressed.
 */
test("the builder says those lines and marks the picked tile pressed", () => {
  assert.match(scene, /note\(pickLine\(/);
  assert.match(scene, /note\(placedLine\(/);
  assert.match(scene, /note\(turnedLine\(/);
  assert.match(scene, /note\(removedLine\(/);
  const paint = scene.slice(scene.indexOf("function paintPickedTile"), scene.indexOf("function clearPick"));
  assert.match(paint, /aria-pressed/);
});
