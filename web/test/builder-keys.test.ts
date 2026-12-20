import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BUILDER_KEY_BINDINGS, KEYS_SHEET_STORAGE, gridLine, keysSheetOpen, keysSheetValue } from "../src/builder-keys.ts";
import { trayLine } from "../src/builder-tray.ts";

/**
 * Showing or hiding the grid says which, and the scene posts that line.
 */
test("showing or hiding the grid says which", () => {
  assert.equal(gridLine(true), "Grid shown.");
  assert.equal(gridLine(false), "Grid hidden.");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(scene, /note\(gridLine\(/);
});

/**
 * Hiding or showing the tray says which, and the builder page posts that line.
 */
test("hiding or showing the tray says which", () => {
  assert.equal(trayLine(true), "Tray hidden.");
  assert.equal(trayLine(false), "Tray shown.");
  const page = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  assert.match(page, /trayLine\(/);
});

/**
 * Escape un-picks an armed tile and says the pick is cleared, before the key sheet toggle runs.
 */
test("escape un-picks a tile and says the pick is cleared", () => {
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  // Isolate the Escape branch, then the armed un-pick inside it.
  const escape = scene.slice(scene.indexOf('event.code === "Escape"'), scene.indexOf('event.code === "KeyV" && !event.ctrlKey'));
  const unpick = escape.slice(escape.indexOf("if (armed)"), escape.indexOf("toggleKeys"));
  assert.match(unpick, /clearPick\(\)/);
  assert.match(unpick, /note\(pickLine\(null\)\)/);
});

/**
 * The F binding names looking at the selection or the cabin.
 */
test("the look key names the selection and the cabin", () => {
  const look = BUILDER_KEY_BINDINGS.find((binding) => binding.keys === "F");
  assert.equal(look?.does, "Look at the selection or the cabin");
});

/**
 * The key sheet stays open unless this browser stored it as closed.
 */
test("the key sheet stays open unless it was closed", () => {
  assert.equal(keysSheetOpen(null), true);
  assert.equal(keysSheetOpen("open"), true);
  assert.equal(keysSheetOpen("closed"), false);
  assert.equal(keysSheetValue(true), "open");
  assert.equal(keysSheetValue(false), "closed");
  assert.equal(KEYS_SHEET_STORAGE, "quoin-builder-keys-sheet");
});

/**
 * The key sheet lists every builder binding, stays at the top right, and the scene handles those keys.
 */
test("the key sheet lists every builder binding and stays at the top right", () => {
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const script = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  // The sheet markup sits between the keys panel and the blank-yard question.
  const sheet = page.slice(page.indexOf('id="builder-keys"'), page.indexOf('id="builder-blank-ask"'));
  assert.match(sheet, /class="builder-keys-sheet"/);
  assert.doesNotMatch(sheet, /\shidden/);
  assert.match(sheet, /id="builder-keys-toggle"/);
  assert.match(sheet, /id="builder-keys-list"/);
  assert.match(css, /\.builder-keys-sheet\s*\{[^}]*position:\s*fixed/);
  assert.match(css, /\.builder-keys-sheet\s*\{[^}]*top:\s*12px/);
  assert.match(css, /\.builder-keys-sheet\s*\{[^}]*right:\s*12px/);
  assert.match(css, /\.builder-keys-sheet\.is-collapsed/);
  assert.match(script, /BUILDER_KEY_BINDINGS/);
  assert.match(script, /builder-keys-list/);
  assert.match(scene, /keysSheetOpen/);
  assert.match(scene, /KEYS_SHEET_STORAGE/);
  assert.match(scene, /is-collapsed/);
  const listed = BUILDER_KEY_BINDINGS.map((binding) => `${binding.keys} ${binding.does}`).join("\n");
  for (const phrase of ["V", "G", "Space", "C", "W A S D", "F", "1", "2", "3", "R", "H", "Show or hide the grid", "N", "Night sky", "Delete", "Backspace", "Ctrl+D", "Shift-click", "Ctrl+Z", "Ctrl+Y", "Ctrl+Shift+Z", "?", "Escape"]) {
    assert.match(listed, new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  for (const code of ["KeyV", "KeyG", "KeyF", "Space", "KeyC", "Digit1", "Digit2", "Digit3", "KeyD", "KeyR", "KeyH", "KeyN", "Delete", "Backspace", "KeyY", "KeyZ", "Slash"]) {
    assert.match(scene, new RegExp(code));
  }
  assert.ok(BUILDER_KEY_BINDINGS.every((binding) => binding.keys.length > 0 && binding.does.length > 0));
});

/**
 * The key sheet explains pick, place, copy, paste, duplicate, and clearing a selection.
 */
test("the key sheet explains pick, place, copy, and paste", () => {
  const listed = BUILDER_KEY_BINDINGS.map((binding) => `${binding.keys} ${binding.does}`).join("\n");
  for (const phrase of [
    "Ctrl+C",
    "Copy the selection",
    "Ctrl+V",
    "Paste",
    "Ctrl+D",
    "Duplicate",
    "Click a tile",
    "Pick it. The next click places one",
    "Click empty ground",
    "Clear the selection",
    "Click a placed build",
    "Select it",
    "Un-pick a tile",
  ]) {
    assert.match(listed, new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});
