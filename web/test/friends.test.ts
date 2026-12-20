import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { formatPublicId } from "../src/vault.ts";
import { friendLine, parseFriends, removeFriend, upsertFriend, friendIdBlank, blankFriendLine, friendIdSelf, ownFriendLine } from "../src/friends.ts";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"), "utf8");

/**
 * Cut a slice of the page between two markers, and fail if either marker is missing.
 */
function slice(from: string, to: string): string {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return html.slice(start, end);
}

const daveId = "abcdabcdabcdabcd";

/**
 * A friend keeps an id and a note, and the send name is the note.
 */
test("a friend keeps an id and a note, and the send name is the note", () => {
  const people = upsertFriend([], daveId, "Dave");
  assert.equal(people.length, 1);
  assert.equal(people[0]?.id, daveId);
  assert.equal(people[0]?.note, "Dave");
  assert.equal(people[0]?.label, "Dave");
  assert.equal(friendLine(people[0]!), formatPublicId(daveId) + " — Dave");
});

/**
 * Adding the same id again can keep the note when the new note is null, or clear it when the note is blank.
 */
test("adding the same id again can change or keep the note", () => {
  const named = upsertFriend([], daveId, "Dave");
  // A null note means "leave the stored note"; a dashed id still matches the bare id.
  const kept = upsertFriend(named, formatPublicId(daveId), null);
  assert.equal(kept[0]?.note, "Dave");
  assert.equal(kept[0]?.label, "Dave");
  const cleared = upsertFriend(named, daveId, "  ");
  assert.equal(cleared[0]?.note, "");
  assert.equal(cleared[0]?.label, formatPublicId(daveId));
  assert.equal(friendLine(cleared[0]!), formatPublicId(daveId));
});

/**
 * A stored friend with no note still shows the public id as the label.
 */
test("a stored friend without a note still shows the id", () => {
  const people = parseFriends([{ id: daveId, label: formatPublicId(daveId) }]);
  assert.equal(people[0]?.note, "");
  assert.equal(people[0]?.label, formatPublicId(daveId));
  assert.equal(friendLine(people[0]!), formatPublicId(daveId));
});

/**
 * Removing a friend drops only that id and leaves the others.
 */
test("removing a friend drops only that id", () => {
  const people = upsertFriend(upsertFriend([], daveId, "Dave"), "1111222233334444", "Ada");
  const left = removeFriend(people, formatPublicId(daveId));
  assert.equal(left.length, 1);
  assert.equal(left[0]?.note, "Ada");
});

/**
 * The friends panel shows this library's id and a name field, and send stays read-only or additions.
 */
test("the friends panel shows my id, a name, and the send path stays read or additions", () => {
  const panel = slice('id="friends-panel"', 'id="backup-panel"');
  assert.match(panel, /id="friends-public-id"/);
  assert.match(panel, /My id/);
  assert.match(panel, /id="friend-id"/);
  assert.match(panel, /id="friend-note"/);
  assert.match(panel, /Add a friend/);
  const send = slice('id="send-panel"', 'id="proof-form"');
  assert.match(send, /Read only/);
  assert.match(send, /Allow additions/);
  assert.equal(send.includes("Edit fully"), false);
  assert.equal(send.includes('value="edit"'), false);
});

/**
 * A blank friend id is refused before any fetch, and the page asks the traveler to type an id.
 */
test("adding a friend with no id says to type one", () => {
  assert.equal(friendIdBlank(""), true);
  assert.equal(friendIdBlank("  -- "), true);
  assert.equal(friendIdBlank("abcd"), false);
  assert.equal(blankFriendLine(), "Type their public id.");
  const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "main.ts"), "utf8");
  const body = main.slice(main.indexOf("async function rememberFriend"), main.indexOf("async function forgetFriend"));
  // The blank check must run before the network call.
  assert.ok(body.indexOf("friendIdBlank") >= 0 && body.indexOf("friendIdBlank") < body.indexOf("fetch("));
  assert.match(body, /blankFriendLine\(/);
});

/**
 * Adding this library as a friend is refused before any fetch, including when the id is dashed or padded.
 */
test("adding this library as a friend says so", () => {
  assert.equal(friendIdSelf("abcd-efgh-ijkl-mnop", "abcdefghijklmnop"), true);
  assert.equal(friendIdSelf(" ABCD ", "abcd"), true);
  assert.equal(friendIdSelf("abcd-efgh-ijkl-mnoq", "abcdefghijklmnop"), false);
  assert.equal(friendIdSelf("  -- ", "abcdefghijklmnop"), false);
  assert.equal(ownFriendLine(), "That id is this library.");
  const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "main.ts"), "utf8");
  const body = main.slice(main.indexOf("async function rememberFriend"), main.indexOf("async function forgetFriend"));
  assert.ok(body.indexOf("friendIdSelf") >= 0 && body.indexOf("friendIdSelf") < body.indexOf("fetch("));
  assert.match(body, /ownFriendLine\(/);
});
