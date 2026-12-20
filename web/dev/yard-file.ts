import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodeLayout, encodeLayout, type LayoutResult } from "../src/yard-layout.ts";

export const YARD_BODY_LIMIT = 256 * 1024;

/**
 * Resolve the yard layout file under the web root.
 *
 * `webRoot` is the Vite project directory. Returns the absolute path of
 * `layouts/yard.json`. Throws when that path would leave the layouts
 * folder. Does not read or write the file.
 */
export function yardLayoutPath(webRoot: string): string {
  const layouts = path.resolve(webRoot, "layouts");
  const file = path.resolve(layouts, "yard.json");
  if (path.relative(layouts, file) !== "yard.json") {
    throw new Error("Refusing to touch a file other than the yard layout.");
  }
  return file;
}

/**
 * Read and decode the saved yard layout.
 *
 * `webRoot` is the Vite project directory. Returns a decoded layout. A
 * missing file is an empty yard with the cabin shown. A file that is too
 * big, is not JSON, or is not a layout returns an error result. Side
 * effects: reads `layouts/yard.json` when it exists.
 */
export function readYardLayout(webRoot: string): LayoutResult {
  const file = yardLayoutPath(webRoot);
  // A missing file is a new yard: empty pieces, flat ground, and the cabin still shown.
  if (!existsSync(file)) {
    return { ok: true, pieces: [], terrain: null, cabin: true, lanterns: false };
  }
  const text = readFileSync(file, "utf8");
  // Refuse a file that is too big to decode, so a bad save cannot stall the builder.
  if (text.length > YARD_BODY_LIMIT) {
    return { ok: false, error: "That layout is too big." };
  }
  try {
    return decodeLayout(JSON.parse(text));
  } catch {
    // Bad JSON is not a layout. The caller gets the same error as a decoded reject.
    return { ok: false, error: "The layout file is not a layout." };
  }
}

/**
 * Decode a posted yard layout and write it to the layout file.
 *
 * `webRoot` is the Vite project directory and `body` is the posted text.
 * Returns the decoded layout, or an error result when the body is too big,
 * is not JSON, or is not a layout. Side effects: creates the layouts
 * folder if needed and writes `layouts/yard.json` only after the layout
 * decodes.
 */
export function writeYardLayout(webRoot: string, body: string): LayoutResult {
  // Refuse a body that is too big before parsing, so a large post never reaches the file.
  if (body.length > YARD_BODY_LIMIT) {
    return { ok: false, error: "That layout is too big." };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    // Bad JSON is refused here. The layout file is left as it was.
    return { ok: false, error: "The layout file is not a layout." };
  }
  const decoded = decodeLayout(parsed);
  if (!decoded.ok) {
    // An unknown piece or a bad size is refused before any write.
    return decoded;
  }
  const file = yardLayoutPath(webRoot);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, encodeLayout(decoded.pieces, decoded.terrain, decoded.cabin, decoded.lanterns), "utf8");
  return decoded;
}
