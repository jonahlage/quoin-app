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
 * A public id written as four groups of four. Dashes in the input are ignored
 * and the letters are shown in lowercase, so the grouping is only for reading.
 */
export function formatPublicId(id: string): string {
  const bare = id.replace(/-/g, "").toLowerCase();
  return bare.slice(0, 4) + "-" + bare.slice(4, 8) + "-" + bare.slice(8, 12) + "-" + bare.slice(12, 16);
}

/**
 * A public id with the dashes removed and the letters lowercased, which is the
 * form stored and compared.
 */
export function barePublicId(id: string): string {
  return id.replace(/-/g, "").toLowerCase();
}

/**
 * Encode bytes as Crockford base32, the alphabet a public id is written in. Bits
 * are emitted as soon as five are ready, so a long input is not held in one
 * integer.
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
 * The public id for an encryption key: Crockford base32 of the first ten bytes
 * of the SHA-256 of its SPKI.
 */
export async function publicIdFromSpki(spki: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytesOf(spki)));
  return crockford(digest.slice(0, 10));
}

let freshExport: { encPkcs8: ArrayBuffer; signPkcs8: ArrayBuffer } | null = null;

/**
 * Take the PKCS#8 bytes captured while a new identity was still extractable, and
 * then forget them. A second call returns nothing, so that exportable copy is
 * handled only once.
 */
export function takeFreshExport(): { encPkcs8: ArrayBuffer; signPkcs8: ArrayBuffer } | null {
  const value = freshExport;
  freshExport = null;
  return value;
}

/**
 * Create a device identity. The ECDH and ECDSA P-256 keys are generated with Web
 * Crypto, a PKCS#8 copy is held once so a backup can be sealed, and the private
 * keys returned here cannot be exported.
 */
export async function generateIdentity(): Promise<IdentityKeys> {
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
 * Copy bytes into a fresh ArrayBuffer so a key import keeps its own copy of these
 * bytes.
 */
function ownedBytes(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

/**
 * Rebuild an identity from the two PKCS#8 private keys. The private keys are
 * imported so they cannot be exported again, and the public id is derived once
 * more from the encryption key.
 */
export async function identityFromPkcs8(encPkcs8: Uint8Array, signPkcs8: Uint8Array): Promise<IdentityKeys> {
  const encBytes = ownedBytes(encPkcs8);
  const signBytes = ownedBytes(signPkcs8);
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
 * of its JWK. A signing key comes back able to verify. The encryption public key
 * is what other readers wrap to.
 */
async function publicFromPkcs8(pkcs8: ArrayBuffer, algorithm: EcKeyImportParams): Promise<CryptoKey> {
  const usages: KeyUsage[] = algorithm.name === "ECDH" ? ["deriveBits"] : ["sign"];
  const extractable = await crypto.subtle.importKey("pkcs8", pkcs8, algorithm, true, usages);
  const jwk = await crypto.subtle.exportKey("jwk", extractable);
  delete jwk.d;
  delete jwk.key_ops;
  const publicUsages: KeyUsage[] = algorithm.name === "ECDSA" ? ["verify"] : [];
  return crypto.subtle.importKey("jwk", jwk, algorithm, true, publicUsages);
}

/**
 * Sign bytes with this device's ECDSA P-256 key.
 */
export async function signBytes(keys: IdentityKeys, data: Uint8Array): Promise<Uint8Array> {
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.signPrivateKey, bytesOf(data));
  return new Uint8Array(signature);
}

/**
 * Check an ECDSA P-256 signature against the signer's public key.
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
 * Seal plaintext for one to eight readers. A fresh 32-byte key encrypts the text
 * with AES-GCM, and each reader gets their own wrap of that key.
 */
export async function encryptFor(plaintext: string, recipients: Recipient[]): Promise<Envelope> {
  if (recipients.length < 1 || recipients.length > 8) {
    throw new Error("A scroll needs one to eight readers.");
  }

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
 * Open a scroll that was wrapped to this device. The wrap whose public id
 * matches this device is unwrapped. When none does, the scroll cannot be read
 * here.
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
 * the writing. The raw key is what the URL fragment carries, so the server never
 * sees it, and the wrap lets the owner read marks after the link is gone.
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
 */
export async function encryptWithKey(plaintext: string, rawKey: Uint8Array): Promise<LinkEnvelope> {
  const sealed = await aesEncrypt(rawKey, encoder.encode(plaintext));
  return { v: 1, iv: base64Url(sealed.iv), ciphertext: base64Url(sealed.ciphertext) };
}

/**
 * Decrypt a link envelope with the raw key that travelled in the URL fragment.
 */
export async function decryptWithKey(envelope: LinkEnvelope, rawKey: Uint8Array): Promise<string> {
  const plain = await aesDecrypt(rawKey, base64UrlDecode(envelope.iv), base64UrlDecode(envelope.ciphertext));
  return new TextDecoder().decode(plain);
}

/**
 * Unwrap a link key with this device's encryption private key, so a mark can
 * still be read after the link fragment is gone.
 */
export async function unwrapLinkKey(wrap: Wrap, privateKey: CryptoKey): Promise<Uint8Array> {
  return unwrapContentKey(wrap, privateKey);
}

/**
 * Import an ECDH P-256 public key from SPKI bytes, so a content key can be
 * wrapped to that reader.
 */
export async function importEncPublic(spki: Uint8Array): Promise<CryptoKey> {
  const copy = new ArrayBuffer(spki.byteLength);
  new Uint8Array(copy).set(spki);
  return crypto.subtle.importKey("spki", copy, { name: "ECDH", namedCurve: "P-256" }, true, []);
}

/**
 * Lowercase hex of the SHA-256 of these bytes. A letter's content hash is this
 * digest of the writing, and the permission is signed over it.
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
 * Read a version-1 scroll envelope. A wrong version, a missing field, or a wrap
 * count outside one to eight is rejected.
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
 * Read a version-1 link envelope. An object that still carries wraps is a full
 * scroll envelope, and is rejected here.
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
 * Re-import a private key so it cannot be exported. The key can then live in
 * IndexedDB without script being able to read the PKCS#8 back out.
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
 * Wrap the content key to one reader. An ephemeral ECDH exchange, HKDF, and
 * AES-GCM produce a wrap that only that reader's private key can open.
 */
async function wrapContentKey(contentKey: Uint8Array, recipient: Recipient): Promise<Wrap> {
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
 * The salt and info are the fixed scroll-wrap values, so every side derives the
 * same key.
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
 * Encrypt with AES-GCM. A raw key is imported for this call, and the iv is
 * twelve fresh random bytes.
 */
async function aesEncrypt(key: CryptoKey | Uint8Array, plaintext: Uint8Array): Promise<{ iv: Uint8Array; ciphertext: Uint8Array }> {
  const cryptoKey = key instanceof Uint8Array ? await importAes(key, ["encrypt"]) : key;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: bytesOf(iv) },
    cryptoKey,
    bytesOf(plaintext),
  ));
  return { iv, ciphertext };
}

/**
 * Decrypt with AES-GCM. A raw key is imported for this call.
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
 * Import a raw AES-GCM key for encrypting or decrypting. The imported key cannot
 * be exported.
 */
function importAes(raw: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", bytesOf(raw), "AES-GCM", false, usages);
}

/**
 * Copy bytes into a Uint8Array backed by its own ArrayBuffer, which is the shape
 * Web Crypto accepts as input.
 */
function bytesOf(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(bytes);
}

/**
 * True for a plain object. Null and arrays are not envelopes, and are rejected
 * by the readers.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
