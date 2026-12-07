import assert from "node:assert/strict";
import { test } from "node:test";
import { composeLetter, deliveryNotice, holderShelfLabel, nextRound, roundsUntouched, type SealedSection } from "../src/letter-page.ts";

test("an added section is attributed and the original text stays first", () => {
  const shown = composeLetter("The river is loud.", [{ author: "Ada", text: "I heard it too." }], "And the owl.");
  assert.ok(shown.body.startsWith("The river is loud."));
  assert.ok(shown.body.includes("— Ada —\nI heard it too."));
  assert.equal(shown.body.slice(shown.draftStart), "And the owl.");
  const returned = composeLetter("The river is loud.", [{ author: "000g-40r4", text: "I heard it too." }], null);
  assert.equal(returned.body.includes("— new —"), false);
  assert.ok(returned.body.includes("— 000g-40r4 —"));
});

test("the delivery notice names the scroll", () => {
  assert.equal(deliveryNotice("Night river"), "The raven is delivering your Night river scroll.");
  assert.equal(deliveryNotice("  "), "The raven is delivering your untitled scroll.");
});

test("a delivered scroll is labeled with the friend, and one in flight stays with the raven", () => {
  assert.equal(holderShelfLabel(true, false, "Ada"), "With the raven");
  assert.equal(holderShelfLabel(false, false, "Ada"), "With Ada");
  assert.equal(holderShelfLabel(false, false, "  "), "With a friend");
  assert.equal(holderShelfLabel(false, true, "Ada"), "");
});

test("a new round copies earlier sections and does not let them change", () => {
  const first: SealedSection = {
    authorPublicId: "aaaa",
    sectionHash: "b".repeat(64),
    signature: "sig-1",
    ciphertext: "friend-round-1",
  };
  const second: SealedSection = {
    authorPublicId: "bbbb",
    sectionHash: "c".repeat(64),
    signature: "sig-2",
    ciphertext: "owner-round-2",
  };
  const posted = nextRound([first], second);
  assert.equal(posted.length, 2);
  assert.equal(roundsUntouched([first], posted), true);
  posted[0].ciphertext = "tampered";
  assert.equal(first.ciphertext, "friend-round-1");
  assert.equal(roundsUntouched([first], posted), false);
  assert.equal(roundsUntouched([first, second], nextRound([first], null)), false);
});
