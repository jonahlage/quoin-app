import assert from "node:assert/strict";
import { test } from "node:test";
import { isTestFriend, mergeTestFriend, testFriendNote } from "../src/test-friend.ts";

test("the test friend is labeled and stays in the list", () => {
  const testCabin = { id: "abcd-efgh-jkmn-pqrs" };
  const merged = mergeTestFriend([], testCabin);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.note, testFriendNote);
  assert.equal(isTestFriend(merged[0] ?? { id: "" }, testCabin), true);
  const again = mergeTestFriend(merged, testCabin);
  assert.equal(again.length, 1);
  assert.equal(mergeTestFriend([{ id: "0123456789abcdef", note: "Ada", label: "Ada" }], null).length, 1);
});
