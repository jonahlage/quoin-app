// Canonical scroll JSON. The browser encrypts these exact bytes. The server
// never sees them. Field order matches the historical DocumentJson canonical form
// so a content hash still names one writing.

const PLATES = new Set(["star", "hairline", "register", "fist", "rule", "corner"]);

export const EMPTY_DOCUMENT =
  '{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}';

/**
 * A scroll rewritten as one canonical JSON string, with the title taken out of
 * it. The browser encrypts these exact bytes, so the string has to be stable.
 */
export type CanonicalDocument = {
  canonical: string;
  title: string;
};

type Loose = Record<string, unknown>;

/**
 * Parse scroll JSON and rewrite it in the field order a content hash depends on.
 *
 * `json` is the scroll as text. Returns the canonical string and the title, or
 * null when the JSON is invalid, the shape is wrong, or the writing is over
 * 64KiB before or after rewriting. Does not encrypt.
 */
export function canonicalize(json: string): CanonicalDocument | null {
  if (byteLength(json) > 64 * 1024) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }

  const written = compose(parsed);
  if (!written || byteLength(written.canonical) > 64 * 1024) {
    return null;
  }

  return written;
}

/**
 * Whether a mark's range lands inside the block it names.
 *
 * `canonical` is the rewritten scroll JSON and `mark` names the block and the
 * character range. Returns true when the mark fits. A figure only accepts an
 * empty range, and a title or paragraph mark has to sit inside the text.
 * Returns false when the JSON cannot be parsed or the block is missing. Does
 * not store the mark.
 */
export function markFits(
  canonical: string,
  mark: { blockId: string; rangeStart: number; rangeEnd: number },
): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(canonical);
  } catch {
    return false;
  }

  if (!isRecord(parsed) || !Array.isArray(parsed.blocks)) {
    return false;
  }

  for (const block of parsed.blocks) {
    if (!isRecord(block) || block.id !== mark.blockId || typeof block.kind !== "string") {
      continue;
    }

    if (block.kind === "figure") {
      return mark.rangeStart === 0 && mark.rangeEnd === 0;
    }

    if ((block.kind !== "title" && block.kind !== "paragraph") || typeof block.text !== "string") {
      return false;
    }

    return mark.rangeEnd <= block.text.length && mark.rangeEnd >= mark.rangeStart;
  }

  return false;
}

/**
 * Check the scroll's fields and write them back in canonical order.
 *
 * `root` is the parsed JSON. Returns the canonical document, or null when a
 * field is missing, extra, or out of range. That order matches the historical
 * form, so an older content hash still names the same writing. Does not hash.
 */
function compose(root: unknown): CanonicalDocument | null {
  if (!isRecord(root)) {
    return null;
  }

  const face = root.face;
  const keys = Object.keys(root);
  const withFace = face !== undefined;
  // Face is optional. When it is present it sits between blocks and pageCount,
  // which is the order older hashes already used for those scrolls.
  const expected = withFace
    ? ["blocks", "face", "pageCount", "runningHead", "thicknessMm", "title", "version"]
    : ["blocks", "pageCount", "runningHead", "thicknessMm", "title", "version"];
  if (!sameKeys(keys, expected)) {
    return null;
  }

  if (root.version !== 1) {
    return null;
  }

  if (withFace && face !== "elegant" && face !== "medieval") {
    return null;
  }

  if (typeof root.title !== "string" || root.title.length > 120) {
    return null;
  }

  if (typeof root.runningHead !== "string" || root.runningHead.length > 40) {
    return null;
  }

  if (root.pageCount !== 4 && root.pageCount !== 8 && root.pageCount !== 16) {
    return null;
  }

  const thickness = thicknessText(root.thicknessMm);
  if (thickness === null) {
    return null;
  }

  if (!Array.isArray(root.blocks) || root.blocks.length > 64) {
    return null;
  }

  const ids = new Set<string>();
  const blocks: string[] = [];
  for (const block of root.blocks) {
    const written = writeBlock(block, root.pageCount, ids);
    if (written === null) {
      return null;
    }

    blocks.push(written);
  }

  let canonical = '{"blocks":[' + blocks.join(",") + "]";
  if (withFace) {
    canonical += ',"face":' + quote(face);
  }

  canonical += ',"pageCount":' + String(root.pageCount);
  canonical += ',"runningHead":' + quote(root.runningHead);
  canonical += ',"thicknessMm":' + thickness;
  canonical += ',"title":' + quote(root.title);
  canonical += ',"version":1}';
  return { canonical, title: root.title };
}

/**
 * Write one title, paragraph, or figure in canonical field order.
 *
 * `block` is one parsed block, `pageCount` is the scroll's page count, and
 * `ids` is the set of block ids already used. Returns the canonical block
 * JSON, or null for any other kind, any extra field, an unknown plate, or a
 * repeated block id. Remembers a new id in `ids`.
 */
function writeBlock(block: unknown, pageCount: number, ids: Set<string>): string | null {
  if (!isRecord(block) || typeof block.kind !== "string") {
    return null;
  }

  if (block.kind === "title" || block.kind === "paragraph") {
    if (!sameKeys(Object.keys(block), ["id", "kind", "page", "text"])) {
      return null;
    }

    const max = block.kind === "title" ? 80 : 8000;
    if (typeof block.text !== "string" || block.text.length > max) {
      return null;
    }

    const identity = readIdentity(block, pageCount, ids);
    if (!identity) {
      return null;
    }

    return '{"id":' + quote(identity.id)
      + ',"kind":' + quote(block.kind)
      + ',"page":' + String(identity.page)
      + ',"text":' + quote(block.text) + "}";
  }

  if (block.kind === "figure") {
    if (!sameKeys(Object.keys(block), ["caption", "id", "kind", "page", "plate"])) {
      return null;
    }

    if (typeof block.caption !== "string" || block.caption.length > 80) {
      return null;
    }

    if (typeof block.plate !== "string" || !PLATES.has(block.plate)) {
      return null;
    }

    const identity = readIdentity(block, pageCount, ids);
    if (!identity) {
      return null;
    }

    return '{"caption":' + quote(block.caption)
      + ',"id":' + quote(identity.id)
      + ',"kind":"figure","page":' + String(identity.page)
      + ',"plate":' + quote(block.plate) + "}";
  }

  return null;
}

/**
 * Read a block's id and page, and remember the id so a later block cannot reuse
 * it.
 *
 * `block` is the parsed block, `pageCount` is the last page, and `ids` is the
 * ids already seen. Returns the id and page, or null when the id is not a
 * blk_ id, the id was already used, or the page falls outside the scroll.
 * Adds a kept id to `ids`.
 */
function readIdentity(block: Loose, pageCount: number, ids: Set<string>): { id: string; page: number } | null {
  if (typeof block.id !== "string" || !isBlockId(block.id) || ids.has(block.id)) {
    return null;
  }

  if (typeof block.page !== "number" || !Number.isInteger(block.page) || block.page < 1 || block.page > pageCount) {
    return null;
  }

  ids.add(block.id);
  return { id: block.id, page: block.page };
}

/**
 * A block id is the prefix blk_ followed by twelve hexadecimal digits.
 *
 * `id` is the candidate. Returns true when it matches that shape. Does not
 * check uniqueness.
 */
function isBlockId(id: string): boolean {
  return /^blk_[0-9a-f]{12}$/.test(id);
}

/**
 * Format a paper thickness for the canonical JSON, in millimetres.
 *
 * `value` is the parsed thickness. Returns the canonical decimal text, or null
 * unless the value is finite, from 0.08 to 0.30, and lands on a hundredth of a
 * millimetre. A tenth such as 0.30 is written as 0.3. Does not change the
 * scroll.
 */
function thicknessText(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  const cents = Math.round(value * 100);
  if (Math.abs(value * 100 - cents) > 1e-6 || cents < 8 || cents > 30) {
    return null;
  }

  return cents % 10 === 0 ? (cents / 100).toFixed(1) : (cents / 100).toFixed(2);
}

/**
 * True when an object has exactly the expected keys, with nothing repeated and
 * nothing extra.
 *
 * `actual` is the keys found and `expected` is the required set. Returns true
 * only when the two sets match. Does not check values.
 */
function sameKeys(actual: string[], expected: string[]): boolean {
  if (actual.length !== expected.length) {
    return false;
  }

  const seen = new Set(actual);
  if (seen.size !== actual.length) {
    return false;
  }

  return expected.every((key) => seen.has(key));
}

/**
 * Wrap a string in JSON quotes, escaping quotes, backslashes, and control
 * characters the way JSON requires.
 *
 * `value` is the raw string. Returns the quoted JSON text. Does not parse.
 */
function quote(value: string): string {
  let out = '"';
  for (const char of value) {
    switch (char) {
      case '"':
        out += '\\"';
        break;
      case "\\":
        out += "\\\\";
        break;
      case "\b":
        out += "\\b";
        break;
      case "\f":
        out += "\\f";
        break;
      case "\n":
        out += "\\n";
        break;
      case "\r":
        out += "\\r";
        break;
      case "\t":
        out += "\\t";
        break;
      default: {
        const code = char.codePointAt(0) ?? 0;
        if (code < 0x20) {
          out += "\\u" + code.toString(16).padStart(4, "0");
        } else {
          out += char;
        }

        break;
      }
    }
  }

  return out + '"';
}

/**
 * The UTF-8 size of a string.
 *
 * `value` is the text. Returns the byte length. The scroll limit is measured
 * in bytes, so a long character is not one unit. Does not encode for storage.
 */
function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * True for a plain object. Null and arrays are not records, and are rejected as
 * scroll JSON.
 *
 * `value` is parsed JSON. Returns true only for a non-null object that is not
 * an array. Does not inspect scroll fields.
 */
function isRecord(value: unknown): value is Loose {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
