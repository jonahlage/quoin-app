import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { backupStamp, emptyBook, keepNamed, readBook, slotKept, uniqueBackupName, withAutosave, writeSlot } from "../src/builder-slots.ts";

/**
 * A filled slot is marked kept. An empty slot, a blank write, and an unknown slot number are not.
 */
test("a filled slot is marked kept and an empty one is not", () => {
  const book = writeSlot(emptyBook(), 0, "{\"pieces\":[]}\n");
  assert.equal(slotKept(book, 0), true);
  assert.equal(slotKept(book, 1), false);
  assert.equal(slotKept(writeSlot(book, 2, ""), 2), false);
  assert.equal(slotKept(book, 9), false);
});

/**
 * Four slots keep a layout, autosave leaves those slots alone, and a bad book still has four slots.
 */
test("four slots keep a layout and autosave leaves them alone", () => {
  const kept = writeSlot(emptyBook(), 1, "{\"pieces\":[]}\n");
  assert.equal(kept.slots.length, 4);
  assert.equal(kept.slots[1], "{\"pieces\":[]}\n");
  assert.equal(kept.slots[0], null);
  const saved = withAutosave(kept, "{\"pieces\":[{\"type\":\"log\"}]}\n");
  assert.equal(saved.autosave?.includes("log"), true);
  // Autosave must not overwrite a kept slot.
  assert.equal(saved.slots[1], kept.slots[1]);
  const again = readBook(JSON.stringify(saved));
  assert.equal(again.slots[1], saved.slots[1]);
  assert.equal(again.autosave, saved.autosave);
  assert.equal(readBook("nope").slots.length, 4);
  assert.equal(writeSlot(kept, 9, "x").slots[1], kept.slots[1]);
});

/**
 * A named backup keeps the layout and leaves the four slots alone. A bad named list is dropped.
 */
test("a named backup keeps the layout and leaves the four slots alone", () => {
  const kept = writeSlot(emptyBook(), 0, "{\"pieces\":[{\"type\":\"log\"}]}\n");
  const named = keepNamed(kept, "Backup Dec 3, 2026, 7:48:05 PM", "{\"pieces\":[]}\n");
  assert.equal(named.slots[0], kept.slots[0]);
  assert.equal(named.autosave, null);
  assert.equal(named.named[0]?.name, "Backup Dec 3, 2026, 7:48:05 PM");
  assert.equal(named.named[0]?.json, "{\"pieces\":[]}\n");
  const again = readBook(JSON.stringify(named));
  assert.equal(again.named[0]?.name, named.named[0]?.name);
  assert.equal(again.named[0]?.json, named.named[0]?.json);
  assert.equal(readBook(JSON.stringify(kept)).named.length, 0);
  assert.equal(readBook("{\"named\":[{\"name\":1,\"json\":\"x\"},{\"json\":\"y\"}]}").named.length, 0);
});

/**
 * A backup name uses the date and time. A second backup at the same stamp gets a suffix, and only twelve named backups stay.
 */
test("a backup name uses the date and time and does not replace an older one", () => {
  const when = new Date(2026, 11, 3, 19, 48, 5);
  assert.equal(backupStamp(when), "Backup Dec 3, 2026, 7:48:05 PM");
  const once = keepNamed(emptyBook(), backupStamp(when), "a");
  assert.equal(uniqueBackupName(once, backupStamp(when)), "Backup Dec 3, 2026, 7:48:05 PM (2)");
  let book = emptyBook();
  for (let index = 0; index < 13; index += 1) {
    book = keepNamed(book, `Backup ${index}`, String(index));
  }
  // The oldest named backup drops when a thirteenth is kept.
  assert.equal(book.named.length, 12);
  assert.equal(book.named[0]?.name, "Backup 12");
  assert.equal(book.named.some((slot) => slot.name === "Backup 0"), false);
});

/**
 * New blank yard and clear by type sit at the top of the pieces panel, above the tray.
 */
test("new blank yard and clear by type sit at the top of the pieces panel", () => {
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const top = page.slice(page.indexOf('aria-label="Pieces"'), page.indexOf('id="builder-ground"'));
  assert.match(top, /id="builder-blank"/);
  assert.match(top, /New blank yard/);
  assert.match(top, /Clear by type/);
  assert.match(top, /id="builder-clear-choice"/);
  assert.match(top, /id="builder-clear"/);
  assert.match(top, /Clear these/);
  assert.ok(page.indexOf('id="builder-blank"') < page.indexOf('id="builder-pieces"'));
  assert.ok(page.indexOf('id="builder-clear"') < page.indexOf('id="builder-find"'));
});

/**
 * New blank yard asks first, backs up before it clears, and does not write the yard file.
 */
test("new blank yard asks first, backs up, and does not write the yard file", () => {
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const script = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  assert.match(page, /id="builder-blank"/);
  assert.match(page, /New blank yard/);
  assert.match(page, /id="builder-blank-ask"/);
  assert.match(page, /id="builder-blank-yes"/);
  assert.match(page, /Clean slate/);
  assert.match(page, /id="builder-blank-mountains"/);
  assert.match(page, /Mountains/);
  assert.match(page, /id="builder-blank-no"/);
  assert.match(page, /Keep this yard/);
  assert.match(page, /id="builder-clear-choice"/);
  assert.match(page, /id="builder-clear"/);
  assert.match(page, /Clear these/);
  assert.match(page, /id="builder-named"/);
  assert.match(page, /keeps a backup/);
  // The first click only shows the question. Clearing waits for yes.
  const ask = script.slice(script.indexOf('"#builder-blank"'), script.indexOf("function clearToBlank"));
  assert.match(ask, /hidden = false/);
  assert.doesNotMatch(ask, /view\.blank/);
  const yes = script.slice(script.indexOf("function clearToBlank"), script.indexOf("function renderNamed"));
  assert.match(yes, /prepareBlank/);
  assert.ok(yes.indexOf("prepareBlank") < yes.indexOf("mountainRing"));
  assert.ok(yes.indexOf("prepareBlank") < yes.indexOf("view.blank"));
  assert.match(yes, /view\.blank\(\)/);
  assert.match(yes, /mountainRing/);
  assert.doesNotMatch(yes, /writeLayout/);
  assert.doesNotMatch(yes, /fetch\(/);
  assert.match(script, /clearChoices/);
  assert.match(script, /view\.clearMatching/);
  assert.match(script, /encodeLayout\(view\.pieces\(\), view\.terrain\(\), view\.cabin\(\), lanternsKept\)/);
  assert.match(script, /decoded\.cabin/);
});

/**
 * The builder keeps four slots, autosave, and a layout file the visitor can export and import.
 */
test("the builder keeps slots, autosave, and a layout file", () => {
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const script = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(page, /data-save-slot="0"/);
  assert.match(page, /data-open-slot="3"/);
  assert.match(page, /id="builder-export"/);
  assert.match(page, /id="builder-import"/);
  assert.match(page, /id="builder-autosave"/);
  assert.match(page, /id="builder-save"/);
  assert.match(page, /id="builder-load"/);
  assert.match(script, /withAutosave/);
  assert.match(script, /slotKept/);
  assert.match(script, /paintSlots/);
  assert.match(script, /readLayout/);
  assert.match(script, /localStorage/);
  assert.match(scene, /onChange/);
});
