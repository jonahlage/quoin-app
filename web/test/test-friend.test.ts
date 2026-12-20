import assert from "node:assert/strict";
import { test } from "node:test";
import { isTestFriend, mergeTestFriend, testFriendNote } from "../src/test-friend.ts";

/**
 * The local test friend is labeled, stays in the list once, and is not added when there is no test cabin.
 */
test("the test friend is labeled and stays in the list", () => {
  const testCabin = { id: "abcd-efgh-jkmn-pqrs" };
  const merged = mergeTestFriend([], testCabin);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.note, testFriendNote);
  assert.equal(isTestFriend(merged[0] ?? { id: "" }, testCabin), true);
  // Merging again must not duplicate the test friend.
  const again = mergeTestFriend(merged, testCabin);
  assert.equal(again.length, 1);
  // With no test cabin, an ordinary friend list is left alone.
  assert.equal(mergeTestFriend([{ id: "0123456789abcdef", note: "Ada", label: "Ada" }], null).length, 1);
});
