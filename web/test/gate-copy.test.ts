import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

/**
 * Sign in can return to New Traveler, closes the twelve-word panel, and Escape does the same.
 */
test("Sign in can return to New Traveler and closes the twelve words", () => {
  const panel = html.slice(html.indexOf('id="sign-in-panel"'), html.indexOf('id="sign-out"'));
  assert.match(panel, /id="sign-in-back"[^>]*>Back</);
  const choices = html.slice(html.indexOf('id="gate-choices"'), html.indexOf('id="sign-in-panel"'));
  assert.equal((choices.match(/<button/g) ?? []).length, 2);
  const leave = main.slice(main.indexOf("function showGateChoices"), main.indexOf("openSignIn.addEventListener"));
  assert.match(leave, /signInPanel\.hidden = true/);
  assert.match(leave, /signInMore\.hidden = true/);
  assert.match(leave, /gateChoices\.hidden = false/);
  assert.match(leave, /openSignIn\.focus\(\)/);
  const open = main.slice(main.indexOf("openSignIn.addEventListener"), main.indexOf("recoverCabin.addEventListener"));
  assert.match(open, /gateChoices\.hidden = true/);
  assert.match(open, /signInPanel\.hidden = false/);
  assert.match(open, /signInMore\.hidden = true/);
  assert.match(main, /signInBack\.addEventListener\([\s\S]*showGateChoices\(\)/);
  const keys = main.slice(main.indexOf('document.addEventListener("keydown"'), main.indexOf("signInButton.addEventListener"));
  assert.match(keys, /!gate\.hidden && !signInPanel\.hidden/);
  assert.match(keys, /showGateChoices\(\)/);
  assert.match(css, /#sign-in-back/);
});

/**
 * The front door offers New Traveler and Sign in, with Recover Cabin on the sign-in panel, and not the old library labels.
 */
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

/**
 * The gate does not tell the traveler to create a library or click the front door.
 */
test("the gate does not tell you to create a library or click the front door", () => {
  assert.doesNotMatch(main, /Create a library, or sign in at the front door/);
  assert.doesNotMatch(main, /Click the front door to go in/);
});

/**
 * The start buttons drop into place, stay hidden until the scene is in, and honour reduced motion.
 */
test("the start buttons drop into place on the cabin", () => {
  assert.match(css, /@keyframes gate-drop/);
  assert.match(css, /translateY\(-22px\)/);
  const hold = css.slice(css.indexOf('body[data-arrival="scene"]'), css.indexOf("@keyframes gate-drop"));
  assert.match(hold, /opacity:\s*0/);
  assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]*data-arrival="scene"/);
});

/**
 * A saved session stays outside until the door is clicked, and load does not ask Hello.
 */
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

/**
 * New Traveler forgets the saved cabin before it creates a passkey, and forget does not ask Hello.
 */
test("New Traveler clears the saved cabin before it creates a passkey", () => {
  const create = main.slice(main.indexOf("async function createDesk"), main.indexOf("async function startFromOutline"));
  const clearAt = create.indexOf("forgetCabin");
  const generateAt = create.indexOf("generateIdentity");
  assert.ok(clearAt >= 0 && generateAt > clearAt);
  const forget = main.slice(main.indexOf("async function forgetCabin"), main.indexOf("async function dropSession"));
  assert.match(forget, /\/sessions\/sign-out/);
  assert.doesNotMatch(forget, /credentials\.get/);
});

/**
 * A new traveler starts with an empty shelf, no starter scroll, and no ready notice.
 */
test("a new traveler starts with an empty shelf and no starter scroll", () => {
  const create = main.slice(main.indexOf("async function createDesk"), main.indexOf("async function startFromOutline"));
  assert.doesNotMatch(create, /postDraft\(/);
  assert.doesNotMatch(create, /kind:\s*"desk"/);
  assert.match(create, /kind:\s*"shelf"/);
  assert.match(create, /rows:\s*\[\]/);
  const enter = main.slice(main.indexOf("async function enterFromGate"), main.indexOf("function showWorkingDesk"));
  assert.doesNotMatch(enter, /A new scroll is ready/);
  assert.doesNotMatch(enter, /presentDraft|postDraft/);
  const sign = main.slice(main.indexOf("async function signIn"), main.indexOf("async function readError"));
  assert.match(sign, /rows\.length === 0/);
  assert.match(sign, /This library has no scroll\./);
});

/**
 * Painting the shelf keeps only scrolls this identity can open.
 */
test("the shelf paints only scrolls this identity can open", () => {
  const paint = main.slice(main.indexOf("function paintShelves"), main.indexOf("function playTake"));
  assert.match(paint, /visibleDrafts\(rows\)/);
});

/**
 * Entering from the front door lands at the interior start, not on the table.
 */
test("the front door lands inside at the start, not on the table", () => {
  const enter = main.slice(main.indexOf("async function enterFromGate"), main.indexOf("function showWorkingDesk"));
  assert.match(enter, /hall\.goStart\(\)/);
  assert.doesNotMatch(enter, /showWorkingDesk|presentDraft|goTable/);
});

/**
 * Back visibility follows the shelf and porch stances.
 */
test("Back uses the shelf and porch stances", () => {
  const sync = main.slice(main.indexOf("function syncBar"), main.indexOf("function showWriting"));
  assert.match(sync, /hideBack\(place, choosing\)/);
});

/**
 * Walking in and starting a new scroll stay quiet; shelving uses a fading notice, not a spoken line.
 */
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

/**
 * The typing hint fades, and the top tools read info, friends, then sound, with no library button.
 */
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

/**
 * What Quoin keeps is on screen before sign-in, opens downward, and does not mention share links or analytics.
 */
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

/**
 * A passkey sign-in without the local key keeps the door shut and asks for the twelve words before the backup opens.
 */
test("a passkey sign-in without the local key keeps the door shut and asks for the twelve words", () => {
  const sign = main.slice(main.indexOf("async function signIn"), main.indexOf("async function readError"));
  assert.match(sign, /!identityKeys \|\| rows\.some\(\(row\) => row\.locked\)/);
  assert.match(sign, /showMissingKeyGate\(signedInElsewhere\)/);
  const missing = main.slice(main.indexOf("function showMissingKeyGate"), main.indexOf("function showAtGateSignedIn"));
  assert.match(missing, /phraseRequired = true/);
  assert.match(missing, /enterHall\.hidden = true/);
  assert.match(missing, /pendingGateEnter = null/);
  assert.match(missing, /hall\.setGateOpen\(false\)/);
  assert.match(missing, /hall\.goGate\(false\)/);
  assert.match(missing, /gate\.hidden = false/);
  assert.match(missing, /signInMore\.hidden = false/);
  assert.match(missing, /signOutButton\.hidden = false/);
  const opened = main.slice(main.indexOf("function showAtGateSignedIn"), main.indexOf("async function enterFromGate"));
  assert.match(opened, /phraseRequired = false/);
  const enter = main.slice(main.indexOf("async function enterFromGate"), main.indexOf("function showWorkingDesk"));
  const guard = enter.indexOf("phraseRequired");
  const walk = enter.indexOf("hall.goStart()");
  // The phrase guard must run before the walk inside.
  assert.ok(guard >= 0 && walk > guard);
  assert.match(enter.slice(0, walk), /hall\.setGateOpen\(false\)/);
  const saved = main.slice(main.indexOf("function showSavedSession"), main.indexOf("async function paintOwnedDrafts"));
  assert.match(saved, /!identityKeys/);
  assert.match(saved, /row\.locked/);
  assert.match(saved, /showMissingKeyGate\(signedInElsewhere\)/);
  const restore = main.slice(main.indexOf("async function restoreWithWords"), main.indexOf("unlockPasskey.addEventListener"));
  const backupAt = restore.indexOf('getCipherBlob("/identity/backup")');
  const doorAt = restore.indexOf("openDoorOntoShelf(");
  assert.ok(backupAt >= 0 && doorAt > backupAt);
});

/**
 * Restore with words on the signed-out door signs in before it opens the backup.
 */
test("restore with words on the signed-out door signs in before it opens the backup", () => {
  const body = main.slice(main.indexOf("async function restoreWithWords"), main.indexOf("unlockPasskey.addEventListener"));
  const signAt = body.indexOf("await signIn()");
  const backupAt = body.indexOf('getCipherBlob("/identity/backup")');
  assert.ok(signAt >= 0 && backupAt > signAt);
  assert.match(body, /remote\.status === 404/);
  assert.doesNotMatch(body, /signInPanel\.hidden = false/);
});

/**
 * The signed-in cabin keeps the public id with friends, and passkey repair stays at the door.
 */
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

/**
 * Cabin controls share one label style and an even gap.
 */
test("cabin controls share one label style and an even gap", () => {
  const button = css.slice(css.indexOf(".chrome button {"), css.indexOf(".chrome button[aria-pressed"));
  assert.match(button, /padding:\s*6px 12px/);
  assert.match(button, /border:\s*2px solid #c4a36a/);
  assert.match(button, /font-family:\s*"Barlow Condensed"/);
  assert.match(button, /letter-spacing:\s*0\.08em/);
  assert.match(button, /text-transform:\s*uppercase/);
  assert.match(css, /\.editor:not\(\[hidden\]\) \{[^}]*gap:\s*8px;/);
  assert.match(css, /\.face-choices \{[^}]*gap:\s*8px;/);
  assert.match(css, /\.gate-choices,\s*\.sign-in-panel \{[^}]*gap:\s*8px;/);
});

/**
 * Clicking a handwriting button selects that face and does not cycle to another.
 */
test("the middle handwriting button selects that face and does not step to another", () => {
  const buttons = html.slice(html.indexOf('class="face-choices"'), html.indexOf("id=\"seal\""));
  assert.match(buttons, /id="face-typed"[^>]*data-face="typed"/);
  assert.match(buttons, /id="face-elegant"[^>]*data-face="elegant"/);
  assert.match(buttons, /id="face-medieval"[^>]*data-face="medieval"/);
  const pick = main.slice(main.indexOf("function chooseClickedFace"), main.indexOf("proofForm.addEventListener"));
  assert.match(pick, /dataset\.face/);
  assert.match(pick, /chooseFace\(face\)/);
  assert.doesNotMatch(pick, /%\s*3/);
  assert.doesNotMatch(pick, /chooseFace\("typed"\)/);
  assert.doesNotMatch(pick, /chooseFace\("elegant"\)/);
  assert.doesNotMatch(pick, /chooseFace\("medieval"\)/);
});

/**
 * Choosing a font redraws the scroll, a click in the words moves the caret, and leaving the porch does not close the scroll.
 */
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
