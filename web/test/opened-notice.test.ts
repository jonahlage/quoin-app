import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { openedScrollNotice } from "../src/opened-notice.ts";

/**
 * Opening a saved scroll names that scroll, trims the title, and calls a blank title Untitled.
 */
test("opening a saved scroll names that scroll", () => {
  assert.equal(openedScrollNotice("Night river"), "Night river is open.");
  assert.equal(openedScrollNotice("  Oak  "), "Oak is open.");
  assert.equal(openedScrollNotice("  "), "Untitled is open.");
});

/**
 * Taking a shelf scroll shows the opened-scroll notice after the desk is up, and does not use the old ready line.
 */
test("taking a shelf scroll says which scroll opened", () => {
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const take = main.slice(main.indexOf("async function takeFromShelf"), main.indexOf("async function attachPasskey"));
  const deskAt = take.indexOf("showWorkingDesk(");
  const noticeAt = take.indexOf("notice(openedScrollNotice(book.title))");
  // The notice must follow the open desk so it names the scroll that is actually showing.
  assert.ok(deskAt >= 0 && noticeAt > deskAt, "the notice follows the open desk and names the scroll");
  assert.doesNotMatch(main, /A new scroll is ready/);
});
