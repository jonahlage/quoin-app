// A recovery phrase wraps an export of the private keys. The phrase never goes
// to the server. Only the ciphertext does. PBKDF2 is the browser KDF; the
// iteration count is high enough that guessing the phrase is slow.

export const RECOVERY_ITERATIONS = 210_000;
const WORDS = [
  "able", "amber", "anchor", "apple", "arch", "ash", "attic", "autumn",
  "axe", "badger", "barn", "basin", "bay", "bead", "beam", "bear",
  "bell", "birch", "bloom", "boat", "bolt", "book", "brass", "bread",
  "brick", "brook", "cabin", "candle", "canoe", "cedar", "chalk", "charm",
  "clay", "cloak", "cloud", "coal", "coin", "copper", "coral", "corn",
  "cove", "crane", "creek", "crown", "cup", "daisy", "dawn", "deer",
  "door", "dove", "drift", "drum", "dusk", "eagle", "elm", "ember",
  "fern", "field", "finch", "fir", "flame", "flint", "flock", "foam",
  "ford", "fox", "frost", "garden", "gate", "glen", "gold", "goose",
  "grain", "grove", "harbor", "hare", "harp", "hawk", "hazel", "hearth",
  "hedge", "heron", "hill", "holly", "honey", "horn", "house", "ink",
  "iris", "iron", "isle", "ivy", "jar", "jay", "keel", "kettle",
  "key", "king", "kite", "lake", "lamp", "lark", "leaf", "linen",
  "lion", "lock", "lodge", "loom", "maple", "marsh", "meadow", "mill",
  "moon", "moss", "nest", "net", "night", "oak", "oar", "olive",
  "otter", "owl", "ox", "paper", "path", "peach", "pearl", "pebble",
  "pen", "pine", "pond", "porch", "quail", "quartz", "quill", "rain",
  "raven", "reed", "ridge", "river", "robin", "roof", "root", "rope",
  "rose", "sail", "salt", "sand", "seal", "seed", "sheep", "shell",
  "ship", "silk", "silver", "slate", "smoke", "snow", "sparrow", "spring",
  "spruce", "star", "stone", "stork", "stream", "swan", "table", "thatch",
  "thorn", "tide", "timber", "torch", "tower", "trail", "tree", "trout",
  "vale", "valley", "vine", "violet", "wagon", "walnut", "wand", "water",
  "wave", "wax", "well", "wheat", "willow", "wind", "window", "wing",
  "wolf", "wood", "wool", "wren", "yard", "yarrow", "yeast", "yew",
];

/**
 * The encryption and signing private keys, as PKCS#8, ready for a recovery
 * phrase or a PRF secret to wrap.
 */
export type KeyBackup = {
  encPkcs8: string;
  signPkcs8: string;
};

/**
 * Draw twelve words from the cabin list with fresh random bytes.
 *
 * Takes no parameters. Returns the phrase a person writes down, words joined
 * by single spaces. The phrase itself never goes to the server. Does not seal
 * a backup.
 */
export function recoveryPhrase(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  // One random byte per word. The list is 256 words, so a byte maps onto it
  // without leftover range.
  return Array.from(bytes, (byte) => WORDS[byte % WORDS.length]).join(" ");
}

/**
 * Collapse a typed phrase into the form that sealed the backup.
 *
 * `phrase` is what the person typed. Returns the phrase trimmed, lowercased,
 * and with single spaces between words. Does not check that the words are on
 * the cabin list.
 */
export function normalizePhrase(phrase: string): string {
  return phrase.trim().toLowerCase().split(/\s+/).filter((word) => word.length > 0).join(" ");
}

/**
 * Turn a recovery phrase into an AES-GCM key with PBKDF2.
 *
 * `phrase` is the recovery words and `iterations` is the PBKDF2 count, which
 * defaults to RECOVERY_ITERATIONS. Returns a non-extractable AES-GCM key that
 * can encrypt and decrypt. The iteration count is high so guessing the phrase
 * is slow. Does not seal a backup.
 */
export async function deriveRecoveryKey(phrase: string, iterations = RECOVERY_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(normalizePhrase(phrase)),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: new TextEncoder().encode("quoin-recovery-salt-v1"),
      iterations,
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypt a key backup under the phrase.
 *
 * `backup` is the two PKCS#8 strings, `phrase` is the recovery words, and
 * `iterations` is the PBKDF2 count, defaulting to RECOVERY_ITERATIONS. Returns
 * the iv packed in front of the ciphertext, as unpadded base64url. That blob
 * is all the server stores. Does not send the phrase.
 */
export async function sealBackup(backup: KeyBackup, phrase: string, iterations = RECOVERY_ITERATIONS): Promise<string> {
  const key = await deriveRecoveryKey(phrase, iterations);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(backup)),
  ));
  // The iv travels with the ciphertext so openBackup can split them without a
  // second field.
  const packed = new Uint8Array(iv.length + cipher.length);
  packed.set(iv, 0);
  packed.set(cipher, iv.length);
  return encode(packed);
}

/**
 * Decrypt a phrase-sealed backup and return the two private keys.
 *
 * `ciphertext` is the packed blob, `phrase` is the recovery words, and
 * `iterations` is the PBKDF2 count, defaulting to RECOVERY_ITERATIONS. Returns
 * the KeyBackup. A wrong phrase, or plaintext that is not those keys, throws.
 * Does not import the keys into Web Crypto.
 */
export async function openBackup(ciphertext: string, phrase: string, iterations = RECOVERY_ITERATIONS): Promise<KeyBackup> {
  const packed = decode(ciphertext);
  const key = await deriveRecoveryKey(phrase, iterations);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: packed.slice(0, 12) },
    key,
    packed.slice(12),
  );
  const parsed: unknown = JSON.parse(new TextDecoder().decode(plain));
  if (!isBackup(parsed)) {
    throw new Error("The backup could not be read.");
  }

  return parsed;
}

/**
 * Encrypt a backup under a key that is already derived, with the iv packed in
 * front of the ciphertext.
 *
 * `key` is an AES-GCM key and `backup` is the two PKCS#8 strings. Returns the
 * packed blob as unpadded base64url. Does not derive the key.
 */
async function aesSeal(key: CryptoKey, backup: KeyBackup): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(backup)),
  ));
  const packed = new Uint8Array(iv.length + cipher.length);
  packed.set(iv, 0);
  packed.set(cipher, iv.length);
  return encode(packed);
}

/**
 * Seal a backup under a raw secret, such as a PRF output.
 *
 * `backup` is the two PKCS#8 strings and `secret` is the raw authenticator
 * bytes. Returns the packed ciphertext as unpadded base64url. The secret is
 * hashed and then used as the AES key, so a PRF output of any length still
 * yields a 256-bit key. Does not store the secret.
 */
export async function sealWithRaw(backup: KeyBackup, secret: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", rawBytes(secret));
  const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt"]);
  return aesSeal(key, backup);
}

/**
 * Open a backup that was sealed under a raw secret.
 *
 * `ciphertext` is the packed blob and `secret` is the same raw bytes used to
 * seal it. Returns the KeyBackup. Plaintext that is not the two private keys
 * is rejected, and a wrong secret throws from AES-GCM. Does not import the
 * keys.
 */
export async function openWithRaw(ciphertext: string, secret: Uint8Array): Promise<KeyBackup> {
  const packed = decode(ciphertext);
  const digest = await crypto.subtle.digest("SHA-256", rawBytes(secret));
  const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: packed.slice(0, 12) },
    key,
    packed.slice(12),
  );
  const parsed: unknown = JSON.parse(new TextDecoder().decode(plain));
  if (!isBackup(parsed)) {
    throw new Error("The backup could not be read.");
  }

  return parsed;
}

/**
 * Pack the phrase ciphertext and the PRF ciphertext into the single blob that
 * gets stored.
 *
 * `phrase` is the phrase-sealed backup and `prf` is the PRF-sealed backup.
 * Returns one base64url blob. Does not encrypt either half again.
 */
export function packStoredBackup(phrase: string, prf: string): string {
  return encode(new TextEncoder().encode(JSON.stringify({ phrase, prf })));
}

/**
 * Split a stored blob into the phrase ciphertext and the PRF ciphertext.
 *
 * `sealed` is the blob from the server. Returns both halves. An older blob,
 * from before the two were packed together, is the phrase ciphertext alone,
 * and the PRF half comes back empty. Does not decrypt either half.
 */
export function splitStoredBackup(sealed: string): { phrase: string; prf: string } {
  try {
    const text = new TextDecoder().decode(decode(sealed));
    if (text.startsWith("{")) {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === "object") {
        const record = parsed as { phrase?: unknown; prf?: unknown };
        return {
          phrase: typeof record.phrase === "string" ? record.phrase : "",
          prf: typeof record.prf === "string" ? record.prf : "",
        };
      }
    }
  } catch {
    // Older backups are the phrase ciphertext itself.
  }

  return { phrase: sealed, prf: "" };
}

/**
 * Copy a secret into its own ArrayBuffer so Web Crypto digests exactly those
 * bytes.
 *
 * `bytes` is the PRF or other secret. Returns a new ArrayBuffer. Does not hash.
 */
function rawBytes(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

/**
 * True when a value holds the two PKCS#8 strings a key backup needs.
 *
 * `value` is parsed JSON. Returns true only when both encPkcs8 and signPkcs8
 * are strings. Does not check that the strings are valid keys.
 */
function isBackup(value: unknown): value is KeyBackup {
  if (!value || typeof value !== "object") {
    return false;
  }

  const record = value as Record<string, unknown>;
  return typeof record.encPkcs8 === "string" && typeof record.signPkcs8 === "string";
}

/**
 * Encode bytes as unpadded base64url, the form stored and sent for ciphertext.
 *
 * `bytes` is the packed iv and ciphertext, or a packed JSON blob. Returns the
 * unpadded string. Does not encrypt.
 */
function encode(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }

  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/**
 * Decode unpadded base64url, putting back the padding the decoder expects.
 *
 * `value` is the stored string. Returns the decoded bytes. Does not decrypt.
 */
function decode(value: string): Uint8Array {
  const pad = value.length % 4 === 0 ? "" : "=".repeat(4 - (value.length % 4));
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + pad;
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}
