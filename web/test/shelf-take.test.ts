import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");

/**
 * Taking a shelf scroll reads it, paints the words, and only then lays the sheet on the table.
 */
test("taking a shelf scroll paints its words before the sheet is laid flat", () => {
  const take = main.slice(main.indexOf("async function takeFromShelf"), main.indexOf("async function attachPasskey"));
  const readAt = take.indexOf("openListed(");
  const openedGuard = take.indexOf("if (!opened)");
  const sealAt = take.indexOf("tableSealed = false");
  const layAt = take.indexOf("playTake(");
  const seated = take.indexOf("openId()");
  const deskAt = take.indexOf("showWorkingDesk(");
  // A failed open must not lay the sheet or clear the seal step.
  assert.ok(readAt >= 0 && openedGuard > readAt && layAt > openedGuard, "a failed open does not lay the sheet");
  assert.ok(sealAt > openedGuard, "a failed open leaves the seal step alone");
  assert.ok(seated > layAt && deskAt > seated, "the desk is shown only after this scroll is on the table");

  const listed = main.slice(main.indexOf("async function openListed"), main.indexOf("async function takeFromShelf"));
  const opened = listed.indexOf("openDesk(");
  const hashAt = listed.indexOf("replaceState(");
  assert.ok(opened >= 0 && hashAt > opened, "the hash changes only after the scroll is read");
  assert.doesNotMatch(listed, /window\.location\.hash\s*=/);
  assert.doesNotMatch(listed, /showWorkingDesk\(/);

  const open = main.slice(main.indexOf("async function openDesk"), main.indexOf("editor.addEventListener(\"submit\""));
  const busyAt = open.indexOf("hall.busy()");
  const applied = open.indexOf("applyBook(");
  assert.ok(busyAt >= 0 && applied > busyAt, "a move that started during the read keeps the page that is already showing");

  const book = main.slice(main.indexOf("function applyBook"), main.indexOf("function selectedPageCount"));
  assert.match(book, /paintHallInk\(\)/);

  const play = main.slice(main.indexOf("function playTake"), main.indexOf("function playReturn"));
  assert.match(play, /return hall\.carry\(/);

  const carry = hall.slice(hall.indexOf("async function carry"), hall.indexOf("function presentDraft"));
  const glide = carry.indexOf("glide(");
  const table = carry.indexOf("putOnTable(");
  // The sheet is laid flat only after the carry comes down.
  assert.ok(glide >= 0 && table > glide, "the sheet is laid flat after it comes down");
});

/**
 * Taking a shelf scroll keeps the room lens during the walk and switches to the table lens after.
 */
test("taking a shelf scroll keeps the room lens until the walk ends", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const carry = hall.slice(hall.indexOf("async function carry"), hall.indexOf("function presentDraft"));
  const walkAt = carry.indexOf("walkToTable()");
  const before = carry.slice(0, walkAt);
  const after = carry.slice(walkAt);
  assert.match(before, /shot = roomShot/);
  assert.match(after, /shot = "table"/);
});
