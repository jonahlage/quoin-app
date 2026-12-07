import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { formatPublicId } from "../src/vault.ts";
import { friendLine, parseFriends, removeFriend, upsertFriend } from "../src/friends.ts";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"), "utf8");

function slice(from: string, to: string): string {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return html.slice(start, end);
}

const daveId = "abcdabcdabcdabcd";

test("a friend keeps an id and a note, and the send name is the note", () => {
  const people = upsertFriend([], daveId, "Dave");
  assert.equal(people.length, 1);
  assert.equal(people[0]?.id, daveId);
  assert.equal(people[0]?.note, "Dave");
  assert.equal(people[0]?.label, "Dave");
  assert.equal(friendLine(people[0]!), formatPublicId(daveId) + " — Dave");
});

test("adding the same id again can change or keep the note", () => {
  const named = upsertFriend([], daveId, "Dave");
  const kept = upsertFriend(named, formatPublicId(daveId), null);
  assert.equal(kept[0]?.note, "Dave");
  assert.equal(kept[0]?.label, "Dave");
  const cleared = upsertFriend(named, daveId, "  ");
  assert.equal(cleared[0]?.note, "");
  assert.equal(cleared[0]?.label, formatPublicId(daveId));
  assert.equal(friendLine(cleared[0]!), formatPublicId(daveId));
});

test("a stored friend without a note still shows the id", () => {
  const people = parseFriends([{ id: daveId, label: formatPublicId(daveId) }]);
  assert.equal(people[0]?.note, "");
  assert.equal(people[0]?.label, formatPublicId(daveId));
  assert.equal(friendLine(people[0]!), formatPublicId(daveId));
});

test("removing a friend drops only that id", () => {
  const people = upsertFriend(upsertFriend([], daveId, "Dave"), "1111222233334444", "Ada");
  const left = removeFriend(people, formatPublicId(daveId));
  assert.equal(left.length, 1);
  assert.equal(left[0]?.note, "Ada");
});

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
