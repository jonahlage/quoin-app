import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

test("the front door offers New Traveler and Sign in, with Recover Cabin on the sign-in panel", () => {
  assert.match(html, /id="new-desk"[^>]*>New Traveler</);
  assert.match(html, /id="open-sign-in"[^>]*>Sign in</);
  assert.match(html, /id="sign-in-panel"/);
  assert.match(html, /id="sign-in"[^>]*>Sign in</);
  assert.match(html, /id="recover-cabin"[^>]*>Recover Cabin</);
  assert.doesNotMatch(html, /Create library/);
  assert.doesNotMatch(html, /Use recovery words/);
  const gate = html.slice(html.indexOf('id="gate"'), html.indexOf('id="enter-hall"'));
  const choices = gate.slice(gate.indexOf('id="gate-choices"'), gate.indexOf('id="sign-in-panel"'));
  assert.equal((choices.match(/<button/g) ?? []).length, 2);
  assert.match(gate, /id="sign-in-panel"[\s\S]*id="recover-cabin"/);
});

test("the gate does not tell you to create a library or click the front door", () => {
  assert.doesNotMatch(main, /Create a library, or sign in at the front door/);
  assert.doesNotMatch(main, /Click the front door to go in/);
});

test("the start buttons drop into place on the cabin", () => {
  assert.match(css, /@keyframes gate-drop/);
  assert.match(css, /translateY\(-22px\)/);
  const hold = css.slice(css.indexOf('body[data-arrival="scene"]'), css.indexOf("@keyframes gate-drop"));
  assert.match(hold, /opacity:\s*0/);
  assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]*data-arrival="scene"/);
});

test("a saved session stays outside until the door is clicked and does not ask Hello on load", () => {
  const start = main.slice(main.indexOf("async function startDesk"), main.indexOf("async function openDesk"));
  assert.match(start, /showSavedSession/);
  assert.doesNotMatch(start, /loadBookList|goStart|credentials\.get|showWorkingDesk|openDesk/);
  const boot = main.slice(main.lastIndexOf("const openedProof"));
  assert.doesNotMatch(boot, /credentials\.get/);
  assert.match(html, /id="sign-out"[^>]*>Sign out</);
  const choices = html.slice(html.indexOf('id="gate-choices"'), html.indexOf('id="sign-in-panel"'));
  assert.equal((choices.match(/<button/g) ?? []).length, 2);
});

test("New Traveler clears the saved cabin before it creates a passkey", () => {
  const create = main.slice(main.indexOf("async function createDesk"), main.indexOf("async function startFromOutline"));
  const clearAt = create.indexOf("forgetCabin");
  const generateAt = create.indexOf("generateIdentity");
  assert.ok(clearAt >= 0 && generateAt > clearAt);
  const forget = main.slice(main.indexOf("async function forgetCabin"), main.indexOf("async function dropSession"));
  assert.match(forget, /\/sessions\/sign-out/);
  assert.doesNotMatch(forget, /credentials\.get/);
});

test("the shelf paints only scrolls this identity can open", () => {
  const paint = main.slice(main.indexOf("function paintShelves"), main.indexOf("function playTake"));
  assert.match(paint, /visibleDrafts\(rows\)/);
});

test("the front door lands inside at the start, not on the table", () => {
  const enter = main.slice(main.indexOf("async function enterFromGate"), main.indexOf("function showWorkingDesk"));
  assert.match(enter, /hall\.goStart\(\)/);
  assert.doesNotMatch(enter, /showWorkingDesk|presentDraft|goTable/);
});

test("Back uses the shelf and porch stances", () => {
  const sync = main.slice(main.indexOf("function syncBar"), main.indexOf("function showWriting"));
  assert.match(sync, /hideBack\(place, choosing\)/);
});

test("walking in and a new scroll stay quiet", () => {
  const load = main.slice(main.indexOf("async function loadBookList"), main.indexOf("async function returnToDesk"));
  const back = main.slice(main.indexOf("async function returnToDesk"), main.indexOf("async function openListed"));
  const start = main.slice(main.indexOf("async function startFromOutline"), main.indexOf("async function deleteOpenScroll"));
  assert.doesNotMatch(load, /The shelf is ready/);
  assert.doesNotMatch(back, /The shelf is ready/);
  assert.doesNotMatch(main, /The shelf is ready/);
  assert.doesNotMatch(start, /This starts a new scroll/);
  assert.match(start, /focusWriting\(\)/);
  assert.match(main, /notice\("It is on the shelf\."\)/);
  assert.doesNotMatch(main, /say\("It is on the shelf\."\)/);
  assert.doesNotMatch(main, /playQuill\(/);
});

test("the typing hint fades and the top tools read info, friends, and sound", () => {
  assert.match(main, /notice\(writingHint\)/);
  assert.match(html, /id="title"[^>]*title="Type on the scroll/);
  assert.match(html, /id="paragraph"[^>]*title="Type on the scroll/);
  const bar = html.slice(html.indexOf('class="top-tools"'), html.indexOf('id="raven-arrival"'));
  const info = bar.indexOf('class="hall-info"');
  const friends = bar.indexOf('id="friends-open"');
  const sound = bar.indexOf('id="sound-toggle"');
  assert.ok(info >= 0 && info < friends && friends < sound);
  assert.doesNotMatch(bar, /id="library-open"/);
});

test("What Quoin keeps is on screen before sign-in and opens downward", () => {
  const tools = html.slice(html.indexOf('class="signed-tools"'), html.indexOf("</div>", html.indexOf('class="signed-tools"')));
  assert.doesNotMatch(tools, /hall-info/);
  assert.match(html, /class="hall-info"/);
  assert.match(html, /What Quoin keeps/);
  const tip = html.slice(html.indexOf('role="tooltip"'), html.indexOf("</span>", html.indexOf('role="tooltip"')));
  assert.match(tip, /Sign in with a passkey/);
  assert.match(tip, /end-to-end encrypted: a title and a body/);
  assert.match(tip, /Recover Cabin uses them on a new browser/);
  assert.match(tip, /Add friends by their public id/);
  assert.match(tip, /Read only or Allow additions/);
  assert.doesNotMatch(tip, /share link|analytics|porch/);
  const note = css.slice(css.indexOf(".hall-info .room-note"), css.indexOf(".hall-info:hover"));
  assert.match(note, /top:\s*calc\(100%/);
  assert.match(css, /body\[data-place="gate"\] \.signed-tools/);
  assert.match(css, /body\[data-place="shelf"\] \.gate-panel/);
  assert.match(css, /body\[data-place="start"\] \.gate-panel/);
});

test("restore with words on the signed-out door signs in before it opens the backup", () => {
  const body = main.slice(main.indexOf("async function restoreWithWords"), main.indexOf("unlockPasskey.addEventListener"));
  const signAt = body.indexOf("await signIn()");
  const backupAt = body.indexOf('getCipherBlob("/identity/backup")');
  assert.ok(signAt >= 0 && backupAt > signAt);
  assert.match(body, /remote\.status === 404/);
  assert.doesNotMatch(body, /signInPanel\.hidden = false/);
});

test("the signed-in cabin keeps the public id with friends and leaves passkey repair at the door", () => {
  assert.doesNotMatch(html, /id="library-open"/);
  assert.doesNotMatch(html, /id="library-panel"/);
  assert.doesNotMatch(html, /id="public-id"/);
  assert.doesNotMatch(html, /id="attach"/);
  assert.doesNotMatch(html, /id="backup-keys"/);
  assert.match(html, /id="friends-public-id"/);
  assert.match(html, /id="recover-cabin"/);
  assert.match(html, /id="new-desk"/);
  const sync = main.slice(main.indexOf("function syncBar"), main.indexOf("function showWriting"));
  assert.doesNotMatch(sync, /libraryPanel|attachButton|backupKeys/);
});

test("a font redraws the scroll and a click in the words moves the caret", () => {
  const choose = main.slice(main.indexOf("function chooseFace"), main.indexOf("function pageCountOf"));
  assert.match(choose, /paintHallInk\(\)/);
  assert.match(main, /onPlaceCaret/);
  assert.match(main, /setSelectionRange/);
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const aim = hall.slice(hall.indexOf("function scrollInCubbyAlongRay"), hall.indexOf("function act"));
  assert.match(aim, /getWorldPosition/);
  assert.doesNotMatch(aim, /home\.distanceTo/);
  const page = hall.slice(hall.lastIndexOf("if (view === \"page\")"), hall.indexOf("At the table, only"));
  assert.match(page, /onPlaceCaret/);
  const leave = hall.slice(hall.indexOf("async function goWindow"), hall.indexOf("function scrollInCubbyAlongRay"));
  assert.doesNotMatch(leave, /browse\(|place = \"shelf\"|openScroll = null/);
});
