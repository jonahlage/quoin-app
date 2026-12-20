import assert from "node:assert/strict";
import { test } from "node:test";
import { RECOVERY_ITERATIONS, normalizePhrase, openBackup, openWithRaw, packStoredBackup, recoveryPhrase, sealBackup, sealWithRaw, splitStoredBackup } from "../src/recovery.ts";

/**
 * A twelve-word phrase seals and opens the key backup, a wrong phrase fails, and the phrase is normalized.
 */
test("a recovery phrase round-trips the key backup and a wrong phrase does not", async () => {
  const phrase = recoveryPhrase();
  assert.equal(phrase.split(" ").length, 12);
  const backup = { encPkcs8: "abc", signPkcs8: "def" };
  // A low iteration count keeps the test fast; the production count is checked separately.
  const sealed = await sealBackup(backup, phrase, 1000);
  assert.equal(sealed.includes("abc"), false);
  const opened = await openBackup(sealed, "  " + phrase.toUpperCase() + " ", 1000);
  assert.deepEqual(opened, backup);
  await assert.rejects(() => openBackup(sealed, "not the phrase", 1000));
  assert.equal(normalizePhrase("  Oak  OWL "), "oak owl");
});

/**
 * Recovery key derivation uses enough iterations to resist guessing.
 */
test("the recovery key derivation is slow enough to resist guessing", () => {
  assert.ok(RECOVERY_ITERATIONS >= 100_000);
});

/**
 * A passkey secret can open the same packed backup, and an older phrase-only backup still opens with the phrase.
 */
test("a passkey secret can open the same backup, and an older backup still opens with the phrase", async () => {
  const backup = { encPkcs8: "abc", signPkcs8: "def" };
  const phrase = "oak owl";
  const phraseSeal = await sealBackup(backup, phrase, 1000);
  const secret = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const prfSeal = await sealWithRaw(backup, secret);
  const packed = packStoredBackup(phraseSeal, prfSeal);
  const stored = splitStoredBackup(packed);
  assert.deepEqual(await openBackup(stored.phrase, phrase, 1000), backup);
  assert.deepEqual(await openWithRaw(stored.prf, secret), backup);
  // An older stored backup is the phrase seal alone, with no PRF half.
  assert.deepEqual(splitStoredBackup(phraseSeal), { phrase: phraseSeal, prf: "" });
});
