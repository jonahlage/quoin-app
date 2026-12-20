import assert from "node:assert/strict";
import { test } from "node:test";
import { openBackup, recoveryPhrase, sealBackup } from "../src/recovery.ts";
import {
  barePublicId,
  base64Url,
  base64UrlDecode,
  crockford,
  decryptEnvelope,
  decryptWithKey,
  encryptFor,
  encryptWithKey,
  formatPublicId,
  generateIdentity,
  identityFromPkcs8,
  publicIdFromSpki,
  sealPlaintext,
  signBytes,
  takeFreshExport,
  unwrapLinkKey,
  verifyBytes,
} from "../src/vault.ts";

/**
 * A Crockford fingerprint of ten bytes is sixteen characters, formats with dashes, and strips case and dashes.
 */
test("crockford fingerprint of ten bytes is sixteen characters", () => {
  const bytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const id = crockford(bytes);
  assert.equal(id, "000g40r40m30e209");
  assert.equal(id.length, 16);
  assert.match(id, /^[0-9abcdefghjkmnpqrstvwxyz]{16}$/);
  assert.equal(formatPublicId(id), "000g-40r4-0m30-e209");
  assert.equal(barePublicId("000G-40R4-0M30-E209"), id);
});

/**
 * The public id is the Crockford prefix of the encryption key, not the signing key, and private keys cannot be exported.
 */
test("public id is the crockford prefix of the encryption key", async () => {
  const keys = await generateIdentity();
  assert.equal(keys.publicId, await publicIdFromSpki(keys.encSpki));
  assert.equal(keys.publicId.length, 16);
  assert.notEqual(keys.publicId, await publicIdFromSpki(keys.signSpki));
  // Non-extractable keys must refuse a pkcs8 export.
  await assert.rejects(() => crypto.subtle.exportKey("pkcs8", keys.encPrivateKey));
  await assert.rejects(() => crypto.subtle.exportKey("pkcs8", keys.signPrivateKey));
});

/**
 * A scroll encrypts to the owner and a second reader, the blob has no plaintext, and a stranger cannot open it.
 */
test("a scroll encrypts to the owner and a second reader, and the server blob has no plaintext", async () => {
  const owner = await generateIdentity();
  const friend = await generateIdentity();
  const plaintext = "quill-sentinel-the-hall-must-not-read-this";
  const envelope = await encryptFor(plaintext, [
    { publicId: owner.publicId, publicKey: owner.encPublicKey },
    { publicId: friend.publicId, publicKey: friend.encPublicKey },
  ]);
  const packed = JSON.stringify(envelope);
  assert.equal(await decryptEnvelope(envelope, owner), plaintext);
  assert.equal(await decryptEnvelope(envelope, friend), plaintext);
  assert.equal(envelope.wraps.length, 2);
  assert.doesNotMatch(packed, /quill-sentinel/);
  assert.equal(envelope.v, 1);

  const stranger = await generateIdentity();
  await assert.rejects(() => decryptEnvelope(envelope, stranger));
});

/**
 * A signature verifies on the original bytes and fails after a flipped byte.
 */
test("signing key verifies and a flipped byte does not", async () => {
  const keys = await generateIdentity();
  const message = new TextEncoder().encode("seal this scroll");
  const signature = await signBytes(keys, message);
  assert.equal(await verifyBytes(keys.signPublicKey, message, signature), true);
  message[0] ^= 0xff;
  assert.equal(await verifyBytes(keys.signPublicKey, message, signature), false);
});

/**
 * A sealed link opens from the fragment key and from the owner wrap, and the packed form hides the title and the key.
 */
test("a sealed link opens from the fragment key and from the owner wrap", async () => {
  const owner = await generateIdentity();
  const plaintext = '{"title":"Sealed night","blocks":[]}';
  const sealed = await sealPlaintext(plaintext, {
    publicId: owner.publicId,
    publicKey: owner.encPublicKey,
  });
  assert.equal(sealed.linkKey.length, 32);
  assert.equal(await decryptWithKey(sealed.envelope, sealed.linkKey), plaintext);
  const unwrapped = await unwrapLinkKey(sealed.linkWrap, owner.encPrivateKey);
  assert.equal(Buffer.from(unwrapped).equals(Buffer.from(sealed.linkKey)), true);
  const packed = JSON.stringify(sealed.envelope) + JSON.stringify(sealed.linkWrap);
  assert.equal(packed.includes("Sealed night"), false);
  assert.equal(packed.includes(Buffer.from(sealed.linkKey).toString("base64url")), false);

  const mark = await encryptWithKey('{"body":"a quiet query"}', sealed.linkKey);
  assert.equal(await decryptWithKey(mark, sealed.linkKey), '{"body":"a quiet query"}');
  assert.equal(JSON.stringify(mark).includes("quiet"), false);
});

/**
 * A recovery phrase restores a working key on a fresh browser, and the restored key can send and receive.
 */
test("a recovery phrase restores a working key, as on a fresh browser", async () => {
  const original = await generateIdentity();
  // takeFreshExport is the one-time pkcs8 copy made at generation, as a backup would store.
  const fresh = takeFreshExport();
  assert.ok(fresh);
  const phrase = recoveryPhrase();
  const sealed = await sealBackup({
    encPkcs8: base64Url(new Uint8Array(fresh.encPkcs8)),
    signPkcs8: base64Url(new Uint8Array(fresh.signPkcs8)),
  }, phrase, 1000);
  const opened = await openBackup(sealed, phrase, 1000);
  const restored = await identityFromPkcs8(base64UrlDecode(opened.encPkcs8), base64UrlDecode(opened.signPkcs8));
  assert.equal(restored.publicId, original.publicId);
  const envelope = await encryptFor("the river at dusk", [{ publicId: original.publicId, publicKey: original.encPublicKey }]);
  assert.equal(await decryptEnvelope(envelope, restored), "the river at dusk");
  const reply = await encryptFor("and the owl", [{ publicId: restored.publicId, publicKey: restored.encPublicKey }]);
  assert.equal(await decryptEnvelope(reply, original), "and the owl");
  assert.equal(JSON.stringify(envelope).includes("river"), false);
});
