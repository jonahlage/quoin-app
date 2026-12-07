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
 * Twelve words drawn from the cabin list with fresh random bytes. This is the
 * phrase a person writes down. The phrase itself never goes to the server.
 */
export function recoveryPhrase(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (byte) => WORDS[byte % WORDS.length]).join(" ");
}

/**
 * Collapse a typed phrase into the form that sealed the backup: trimmed,
 * lowercase, and single spaces between words.
 */
export function normalizePhrase(phrase: string): string {
  return phrase.trim().toLowerCase().split(/\s+/).filter((word) => word.length > 0).join(" ");
}

/**
 * Turn a recovery phrase into an AES-GCM key with PBKDF2. The iteration count is
 * high so guessing the phrase is slow, and the derived key cannot be exported.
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
 * Encrypt a key backup under the phrase. What comes back is the iv and
 * ciphertext, which is all the server stores.
 */
export async function sealBackup(backup: KeyBackup, phrase: string, iterations = RECOVERY_ITERATIONS): Promise<string> {
  const key = await deriveRecoveryKey(phrase, iterations);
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
 * Decrypt a phrase-sealed backup and return the two private keys. A wrong
 * phrase, or plaintext that is not those keys, throws.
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
 * Seal a backup under a raw secret, such as a PRF output. The secret is hashed
 * and then used as the AES key.
 */
export async function sealWithRaw(backup: KeyBackup, secret: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", rawBytes(secret));
  const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt"]);
  return aesSeal(key, backup);
}

/**
 * Open a backup that was sealed under a raw secret. Plaintext that is not the
 * two private keys is rejected.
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
 */
export function packStoredBackup(phrase: string, prf: string): string {
  return encode(new TextEncoder().encode(JSON.stringify({ phrase, prf })));
}

/**
 * Split a stored blob into the phrase ciphertext and the PRF ciphertext. An
 * older blob, from before the two were packed together, is the phrase ciphertext
 * alone.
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
 */
function rawBytes(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

/**
 * True when a value holds the two PKCS#8 strings a key backup needs.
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
