// Device identity for Quoin scrolls.
//
// The encryption key is ECDH P-256 and the signing key is ECDSA P-256. Both are
// generated with Web Crypto, which every current browser and the test runtime
// implement. The private keys are re-imported as non-extractable and then kept
// in IndexedDB (see key-store.ts). They are never sent to the server.
//
// WebAuthn PRF was considered and not used. Wrapping a key with the PRF output
// requires the private key to be exportable, and PRF is still missing on some
// authenticators, so a library that required it would fail on passkeys that
// otherwise sign in. A wrapped copy stored on the server would also leave the
// device. This design does not store one. Losing the browser profile or the device
// loses the private keys. The passkey can still sign in, and the server still
// has the ciphertext and the public key, but those scrolls cannot be decrypted.
// There is no recovery passphrase yet. That limit is accepted.
//
// A scroll is AES-GCM under a fresh 32-byte key. That key is wrapped to each
// reader with ECDH + HKDF, one wrap per public id. Today the only reader is the
// owner. A later send can append wraps for other public ids without a new
// envelope version. A sealed link uses a different AES key carried in the URL
// fragment, which the browser does not send to the server, and wraps that same
// key to the owner so marks can be read after the link is gone.

const encoder = new TextEncoder();

export const WRAP_SALT = encoder.encode("quoin-wrap-salt-v1");
export const WRAP_INFO = encoder.encode("quoin-scroll-key-v1");

const CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz";

/**
 * One reader's wrap of a content key: their public id, the ephemeral public key,
 * the iv, and the wrapped key.
 */
export type Wrap = {
  publicId: string;
  epk: string;
  iv: string;
  ciphertext: string;
};

/**
 * A sealed scroll at version 1. The writing is AES-GCM ciphertext, and each
 * reader has their own wrap of the content key.
 */
export type Envelope = {
  v: 1;
  iv: string;
  ciphertext: string;
  wraps: Wrap[];
};

/**
 * A sealed link at version 1: the AES-GCM iv and ciphertext. The key is not
 * stored here. It travels in the URL fragment, which the browser does not send
 * to the server.
 */
export type LinkEnvelope = {
  v: 1;
  iv: string;
  ciphertext: string;
};

/**
 * The keys this device holds. Encryption is an ECDH P-256 pair, signing is an
 * ECDSA P-256 pair, and the public id is derived from the encryption public key.
 */
export type IdentityKeys = {
  publicId: string;
  encPublicKey: CryptoKey;
  encPrivateKey: CryptoKey;
  signPublicKey: CryptoKey;
  signPrivateKey: CryptoKey;
  encSpki: Uint8Array;
  signSpki: Uint8Array;
};

/**
 * A reader a content key can be wrapped to: their public id and their encryption
 * public key.
 */
export type Recipient = {
  publicId: string;
  publicKey: CryptoKey;
};

/**
 * Group a public id as four blocks of four so a person can read it.
 *
 * `id` is the public id, with or without dashes. Returns the grouped lowercase
 * form. Dashes in the input are ignored. Does not change stored identity.
 */
export function formatPublicId(id: string): string {
  const bare = id.replace(/-/g, "").toLowerCase();
  return bare.slice(0, 4) + "-" + bare.slice(4, 8) + "-" + bare.slice(8, 12) + "-" + bare.slice(12, 16);
}

/**
 * Strip a public id down to the form stored and compared.
 *
 * `id` is the public id as typed or shown. Returns the letters lowercased with
 * dashes removed. Does not look the id up.
 */
export function barePublicId(id: string): string {
  return id.replace(/-/g, "").toLowerCase();
}

/**
 * Encode bytes as Crockford base32, the alphabet a public id is written in.
 *
 * `bytes` is the digest slice a public id is taken from. Returns the Crockford
 * string. Bits are emitted as soon as five are ready, so a long input is not
 * held in one integer. Does not hash the bytes.
 */
export function crockford(bytes: Uint8Array): string {
  // Emit as we go and keep only the unsent bits. A 32-bit shift would drop
  // them if the whole input stayed in one integer.
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD[(buffer >> bits) & 31];
    }

    buffer &= (1 << bits) - 1;
  }

  if (bits > 0) {
    out += CROCKFORD[(buffer << (5 - bits)) & 31];
  }

  return out;
}

/**
 * Derive the public id for an encryption key.
 *
 * `spki` is the encryption public key in SPKI form. Returns Crockford base32 of
 * the first ten bytes of the SHA-256 of that SPKI. Does not store the id.
 */
export async function publicIdFromSpki(spki: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytesOf(spki)));
  // Ten bytes is sixteen Crockford characters, the length a public id is shown in.
  return crockford(digest.slice(0, 10));
}

let freshExport: { encPkcs8: ArrayBuffer; signPkcs8: ArrayBuffer } | null = null;

/**
 * Take the PKCS#8 bytes captured while a new identity was still extractable,
 * and then forget them.
 *
 * Takes no parameters. Returns the encryption and signing PKCS#8 copies, or
 * null when none are waiting. A second call returns nothing, so that exportable
 * copy is handled only once. Clears the held export.
 */
export function takeFreshExport(): { encPkcs8: ArrayBuffer; signPkcs8: ArrayBuffer } | null {
  const value = freshExport;
  freshExport = null;
  return value;
}

/**
 * Create a device identity.
 *
 * Takes no parameters. Returns the public id, both key pairs, and both SPKI
 * copies. The ECDH and ECDSA P-256 keys are generated with Web Crypto. A PKCS#8
 * copy is held once so a backup can be sealed, and the private keys returned
 * here cannot be exported. Writes the one-time export held for takeFreshExport.
 */
export async function generateIdentity(): Promise<IdentityKeys> {
  // Generate extractable so the PKCS#8 backup can be taken, then lock the
  // private keys so IndexedDB cannot hand the bytes back to script.
  const enc = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const sign = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  freshExport = {
    encPkcs8: await crypto.subtle.exportKey("pkcs8", enc.privateKey),
    signPkcs8: await crypto.subtle.exportKey("pkcs8", sign.privateKey),
  };
  const encPrivate = await lockPrivate(enc.privateKey, { name: "ECDH", namedCurve: "P-256" }, ["deriveBits"]);
  const signPrivate = await lockPrivate(sign.privateKey, { name: "ECDSA", namedCurve: "P-256" }, ["sign"]);
  const encSpki = new Uint8Array(await crypto.subtle.exportKey("spki", enc.publicKey));
  const signSpki = new Uint8Array(await crypto.subtle.exportKey("spki", sign.publicKey));
  const publicId = await publicIdFromSpki(encSpki);
  return {
    publicId,
    encPublicKey: enc.publicKey,
    encPrivateKey: encPrivate,
    signPublicKey: sign.publicKey,
    signPrivateKey: signPrivate,
    encSpki,
    signSpki,
  };
}

/**
 * Copy bytes into a fresh ArrayBuffer so a key import keeps its own copy.
 *
 * `bytes` is the PKCS#8 or other key material. Returns a new ArrayBuffer with
 * those bytes. Does not import a key.
 */
function ownedBytes(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

/**
 * Rebuild an identity from the two PKCS#8 private keys.
 *
 * `encPkcs8` is the encryption private key and `signPkcs8` is the signing
 * private key, both as PKCS#8. Returns the same IdentityKeys a new library
 * would hold. The private keys are imported so they cannot be exported again,
 * and the public id is derived once more from the encryption key. Does not
 * write IndexedDB.
 */
export async function identityFromPkcs8(encPkcs8: Uint8Array, signPkcs8: Uint8Array): Promise<IdentityKeys> {
  const encBytes = ownedBytes(encPkcs8);
  const signBytes = ownedBytes(signPkcs8);
  // Import as non-extractable so a restored identity matches a freshly locked one.
  const encPrivateKey = await crypto.subtle.importKey("pkcs8", encBytes, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const signPrivateKey = await crypto.subtle.importKey("pkcs8", signBytes, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const encPublicKey = await publicFromPkcs8(encBytes, { name: "ECDH", namedCurve: "P-256" });
  const signPublicKey = await publicFromPkcs8(signBytes, { name: "ECDSA", namedCurve: "P-256" });
  const encSpki = new Uint8Array(await crypto.subtle.exportKey("spki", encPublicKey));
  const signSpki = new Uint8Array(await crypto.subtle.exportKey("spki", signPublicKey));
  const publicId = await publicIdFromSpki(encSpki);
  return {
    publicId,
    encPublicKey,
    encPrivateKey,
    signPublicKey,
    signPrivateKey,
    encSpki,
    signSpki,
  };
}

/**
 * Recover the public key from a PKCS#8 private key by dropping the private part
 * of its JWK.
 *
 * `pkcs8` is the private key bytes and `algorithm` is ECDH or ECDSA on P-256.
 * Returns the matching public CryptoKey. A signing key comes back able to
 * verify. The encryption public key is what other readers wrap to. Does not
 * keep the extractable private import.
 */
async function publicFromPkcs8(pkcs8: ArrayBuffer, algorithm: EcKeyImportParams): Promise<CryptoKey> {
  const usages: KeyUsage[] = algorithm.name === "ECDH" ? ["deriveBits"] : ["sign"];
  // PKCS#8 import needs the private usages. The public key is rebuilt from the
  // JWK after the private scalar is dropped.
  const extractable = await crypto.subtle.importKey("pkcs8", pkcs8, algorithm, true, usages);
  const jwk = await crypto.subtle.exportKey("jwk", extractable);
  delete jwk.d;
  delete jwk.key_ops;
  const publicUsages: KeyUsage[] = algorithm.name === "ECDSA" ? ["verify"] : [];
  return crypto.subtle.importKey("jwk", jwk, algorithm, true, publicUsages);
}

/**
 * Sign bytes with this device's ECDSA P-256 key.
 *
 * `keys` is this device's identity and `data` is the bytes to sign. Returns the
 * raw signature. Does not send the signature anywhere.
 */
export async function signBytes(keys: IdentityKeys, data: Uint8Array): Promise<Uint8Array> {
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.signPrivateKey, bytesOf(data));
  return new Uint8Array(signature);
}

/**
 * Check an ECDSA P-256 signature against the signer's public key.
 *
 * `publicKey` is the signer's ECDSA public key, `data` is the signed bytes, and
 * `signature` is the signature to check. Returns true when the signature
 * matches. Does not change the keys.
 */
export async function verifyBytes(publicKey: CryptoKey, data: Uint8Array, signature: Uint8Array): Promise<boolean> {
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    bytesOf(signature),
    bytesOf(data),
  );
}

/**
 * Seal plaintext for one to eight readers.
 *
 * `plaintext` is the writing and `recipients` is each reader's public id and
 * encryption key. Returns a version-1 envelope. A fresh 32-byte key encrypts
 * the text with AES-GCM, and each reader gets their own wrap of that key.
 * Throws when the reader count is outside one to eight. Does not store the
 * envelope.
 */
export async function encryptFor(plaintext: string, recipients: Recipient[]): Promise<Envelope> {
  if (recipients.length < 1 || recipients.length > 8) {
    throw new Error("A scroll needs one to eight readers.");
  }

  // A new content key each time, so two seals of the same writing do not share
  // ciphertext. The key itself never leaves this function except inside wraps.
  const contentKey = crypto.getRandomValues(new Uint8Array(32));
  const sealed = await aesEncrypt(contentKey, encoder.encode(plaintext));
  const wraps: Wrap[] = [];
  for (const recipient of recipients) {
    wraps.push(await wrapContentKey(contentKey, recipient));
  }

  return {
    v: 1,
    iv: base64Url(sealed.iv),
    ciphertext: base64Url(sealed.ciphertext),
    wraps,
  };
}

/**
 * Open a scroll that was wrapped to this device.
 *
 * `envelope` is the sealed scroll and `keys` is this device's identity. Returns
 * the plaintext. The wrap whose public id matches this device is unwrapped.
 * When none does, the scroll cannot be read here and this throws. Does not
 * change the envelope.
 */
export async function decryptEnvelope(envelope: Envelope, keys: IdentityKeys): Promise<string> {
  const wrap = envelope.wraps.find((item) => item.publicId === keys.publicId);
  if (!wrap) {
    throw new Error("This scroll is not wrapped to this device.");
  }

  const contentKey = await unwrapContentKey(wrap, keys.encPrivateKey);
  const plain = await aesDecrypt(contentKey, base64UrlDecode(envelope.iv), base64UrlDecode(envelope.ciphertext));
  return new TextDecoder().decode(plain);
}

/**
 * A new sealed link: the ciphertext envelope, the owner's wrap of the link key,
 * the raw link key for the URL fragment, and the hash of the plaintext.
 */
export type SealedBytes = {
  envelope: LinkEnvelope;
  linkWrap: Wrap;
  linkKey: Uint8Array;
  contentHash: string;
};

/**
 * Seal plaintext under a fresh link key, wrap that key to the owner, and hash
 * the writing.
 *
 * `plaintext` is the writing and `owner` is this library's public id and
 * encryption key. Returns the link envelope, the owner wrap, the raw link key,
 * and the content hash. The raw key is what the URL fragment carries, so the
 * server never sees it, and the wrap lets the owner read marks after the link
 * is gone. Does not put the key on the server.
 */
export async function sealPlaintext(plaintext: string, owner: Recipient): Promise<SealedBytes> {
  const linkKey = crypto.getRandomValues(new Uint8Array(32));
  const envelope = await encryptWithKey(plaintext, linkKey);
  const linkWrap = await wrapContentKey(linkKey, owner);
  const contentHash = await sha256Hex(encoder.encode(plaintext));
  return { envelope, linkWrap, linkKey, contentHash };
}

/**
 * Encrypt plaintext with a raw AES key and return it as a link envelope.
 *
 * `plaintext` is the writing and `rawKey` is the 32-byte AES key. Returns a
 * version-1 link envelope with no wraps. Does not wrap the key to anyone.
 */
export async function encryptWithKey(plaintext: string, rawKey: Uint8Array): Promise<LinkEnvelope> {
  const sealed = await aesEncrypt(rawKey, encoder.encode(plaintext));
  return { v: 1, iv: base64Url(sealed.iv), ciphertext: base64Url(sealed.ciphertext) };
}

/**
 * Decrypt a link envelope with the raw key that travelled in the URL fragment.
 *
 * `envelope` is the link ciphertext and `rawKey` is the fragment key. Returns
 * the plaintext. Throws when the key or the ciphertext does not match. Does not
 * look up an owner wrap.
 */
export async function decryptWithKey(envelope: LinkEnvelope, rawKey: Uint8Array): Promise<string> {
  const plain = await aesDecrypt(rawKey, base64UrlDecode(envelope.iv), base64UrlDecode(envelope.ciphertext));
  return new TextDecoder().decode(plain);
}

/**
 * Unwrap a link key with this device's encryption private key, so a mark can
 * still be read after the link fragment is gone.
 *
 * `wrap` is the owner's wrap of the link key and `privateKey` is this device's
 * ECDH private key. Returns the raw link key. Throws when the wrap does not
 * open. Does not decrypt the letter itself.
 */
export async function unwrapLinkKey(wrap: Wrap, privateKey: CryptoKey): Promise<Uint8Array> {
  return unwrapContentKey(wrap, privateKey);
}

/**
 * Import an ECDH P-256 public key from SPKI bytes, so a content key can be
 * wrapped to that reader.
 *
 * `spki` is the reader's encryption public key. Returns an extractable ECDH
 * public CryptoKey with no usages, which is what deriveBits needs as the peer
 * key. Copies the bytes first so the caller can reuse the original buffer.
 */
export async function importEncPublic(spki: Uint8Array): Promise<CryptoKey> {
  const copy = new ArrayBuffer(spki.byteLength);
  new Uint8Array(copy).set(spki);
  return crypto.subtle.importKey("spki", copy, { name: "ECDH", namedCurve: "P-256" }, true, []);
}

/**
 * Hash bytes as lowercase hex of SHA-256.
 *
 * `bytes` is the writing or other payload. Returns the 64-character hex digest.
 * A letter's content hash is this digest of the writing, and the permission is
 * signed over it. Does not sign anything.
 */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytesOf(bytes)));
  let hex = "";
  for (const byte of digest) {
    hex += byte.toString(16).padStart(2, "0");
  }

  return hex;
}

/**
 * Encode bytes as unpadded base64url, for ciphertext and keys that travel in
 * JSON.
 *
 * `bytes` is the raw ciphertext, iv, or key. Returns the unpadded base64url
 * string. Does not encrypt.
 */
export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Decode unpadded base64url from a JSON field back into bytes.
 *
 * `value` is the stored base64url. Returns the decoded bytes. Padding is put
 * back because atob expects it. Does not check that the bytes are a valid
 * envelope.
 */
export function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  const binary = atob(padded + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

/**
 * Read a version-1 scroll envelope.
 *
 * `value` is JSON already parsed, or any other value. Returns the envelope, or
 * null when the version is wrong, a field is missing, a wrap is malformed, or
 * the wrap count is outside one to eight. Does not decrypt.
 */
export function readEnvelope(value: unknown): Envelope | null {
  if (!isRecord(value) || value.v !== 1 || typeof value.iv !== "string" || typeof value.ciphertext !== "string") {
    return null;
  }

  if (!Array.isArray(value.wraps) || value.wraps.length < 1 || value.wraps.length > 8) {
    return null;
  }

  const wraps: Wrap[] = [];
  for (const item of value.wraps) {
    const wrap = readWrap(item);
    if (!wrap) {
      return null;
    }

    wraps.push(wrap);
  }

  return { v: 1, iv: value.iv, ciphertext: value.ciphertext, wraps };
}

/**
 * Read a version-1 link envelope.
 *
 * `value` is JSON already parsed, or any other value. Returns the link
 * envelope, or null when the version or fields are wrong. An object that still
 * carries wraps is a full scroll envelope, and is rejected here. Does not
 * decrypt.
 */
export function readLinkEnvelope(value: unknown): LinkEnvelope | null {
  if (!isRecord(value) || value.v !== 1 || typeof value.iv !== "string" || typeof value.ciphertext !== "string") {
    return null;
  }

  if ("wraps" in value) {
    return null;
  }

  return { v: 1, iv: value.iv, ciphertext: value.ciphertext };
}

/**
 * Read one wrap, storing the public id in its bare form so later comparisons
 * line up.
 *
 * `value` is one wrap object from JSON. Returns the wrap, or null when a field
 * is missing or not a string. Does not unwrap the content key.
 */
export function readWrap(value: unknown): Wrap | null {
  if (!isRecord(value)
    || typeof value.publicId !== "string"
    || typeof value.epk !== "string"
    || typeof value.iv !== "string"
    || typeof value.ciphertext !== "string") {
    return null;
  }

  return {
    publicId: barePublicId(value.publicId),
    epk: value.epk,
    iv: value.iv,
    ciphertext: value.ciphertext,
  };
}

/**
 * Re-import a private key so it cannot be exported.
 *
 * `extractable` is the freshly generated private key, `algorithm` is ECDH or
 * ECDSA on P-256, and `usages` is the operations the locked key may perform.
 * Returns a non-extractable CryptoKey. The key can then live in IndexedDB
 * without script being able to read the PKCS#8 back out. The extractable
 * original is not stored.
 */
async function lockPrivate(
  extractable: CryptoKey,
  algorithm: EcKeyImportParams,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", extractable);
  return crypto.subtle.importKey("pkcs8", pkcs8, algorithm, false, usages);
}

/**
 * Wrap the content key to one reader.
 *
 * `contentKey` is the raw 32-byte AES key and `recipient` is that reader's
 * public id and encryption key. Returns the wrap. An ephemeral ECDH exchange,
 * HKDF, and AES-GCM produce a wrap that only that reader's private key can
 * open. The ephemeral private key is discarded after the wrap is built.
 */
async function wrapContentKey(contentKey: Uint8Array, recipient: Recipient): Promise<Wrap> {
  // A fresh ephemeral pair per wrap, so two readers of the same content key
  // do not share a wrapping secret.
  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const shared = await crypto.subtle.deriveBits(
    { name: "ECDH", public: recipient.publicKey },
    ephemeral.privateKey,
    256,
  );
  const wrapping = await hkdfKey(new Uint8Array(shared), ["encrypt"]);
  const sealed = await aesEncrypt(wrapping, contentKey);
  const epk = new Uint8Array(await crypto.subtle.exportKey("spki", ephemeral.publicKey));
  return {
    publicId: recipient.publicId,
    epk: base64Url(epk),
    iv: base64Url(sealed.iv),
    ciphertext: base64Url(sealed.ciphertext),
  };
}

/**
 * Open a wrap with this device's ECDH private key and return the content key.
 *
 * `wrap` is one reader's wrap and `privateKey` is this device's ECDH private
 * key. Returns the raw content key. Throws when the wrap was made for another
 * key or the ciphertext was changed. Does not decrypt the scroll body.
 */
async function unwrapContentKey(wrap: Wrap, privateKey: CryptoKey): Promise<Uint8Array> {
  const ephemeral = await crypto.subtle.importKey(
    "spki",
    bytesOf(base64UrlDecode(wrap.epk)),
    { name: "ECDH", namedCurve: "P-256" },
    true,
    [],
  );
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: ephemeral }, privateKey, 256);
  const wrapping = await hkdfKey(new Uint8Array(shared), ["decrypt"]);
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytesOf(base64UrlDecode(wrap.iv)) },
    wrapping,
    bytesOf(base64UrlDecode(wrap.ciphertext)),
  );
  return new Uint8Array(raw);
}

/**
 * Derive the AES key that protects a content key, from the ECDH shared secret.
 *
 * `shared` is the 32-byte ECDH output and `usages` is encrypt or decrypt.
 * Returns a non-extractable AES-GCM key. The salt and info are the fixed
 * scroll-wrap values, so every side derives the same key. Does not wrap a
 * content key by itself.
 */
async function hkdfKey(shared: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey("raw", bytesOf(shared), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: WRAP_SALT, info: WRAP_INFO },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    usages,
  );
}

/**
 * Encrypt with AES-GCM.
 *
 * `key` is a CryptoKey or a raw 32-byte key, and `plaintext` is the bytes to
 * seal. Returns a fresh 12-byte iv and the ciphertext. A raw key is imported
 * for this call. Does not wrap the key.
 */
async function aesEncrypt(key: CryptoKey | Uint8Array, plaintext: Uint8Array): Promise<{ iv: Uint8Array; ciphertext: Uint8Array }> {
  const cryptoKey = key instanceof Uint8Array ? await importAes(key, ["encrypt"]) : key;
  // AES-GCM needs a unique iv for each seal under the same key.
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: bytesOf(iv) },
    cryptoKey,
    bytesOf(plaintext),
  ));
  return { iv, ciphertext };
}

/**
 * Decrypt with AES-GCM.
 *
 * `key` is a CryptoKey or a raw key, `iv` is the 12-byte iv, and `ciphertext`
 * is the sealed bytes. Returns the plaintext. A raw key is imported for this
 * call. Throws when the tag does not match. Does not unwrap a content key.
 */
async function aesDecrypt(key: CryptoKey | Uint8Array, iv: Uint8Array, ciphertext: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = key instanceof Uint8Array ? await importAes(key, ["decrypt"]) : key;
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytesOf(iv) },
    cryptoKey,
    bytesOf(ciphertext),
  );
  return new Uint8Array(plain);
}

/**
 * Import a raw AES-GCM key for encrypting or decrypting.
 *
 * `raw` is the key bytes and `usages` is encrypt or decrypt. Returns a
 * CryptoKey that cannot be exported. Does not generate a new key.
 */
function importAes(raw: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", bytesOf(raw), "AES-GCM", false, usages);
}

/**
 * Copy bytes into a Uint8Array backed by its own ArrayBuffer, which is the
 * shape Web Crypto accepts as input.
 *
 * `bytes` is the source view. Returns a new Uint8Array with the same bytes.
 * Does not change the source.
 */
function bytesOf(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(bytes);
}

/**
 * True for a plain object. Null and arrays are not envelopes, and are rejected
 * by the readers.
 *
 * `value` is any parsed JSON. Returns true only for a non-null object that is
 * not an array. Does not inspect envelope fields.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
