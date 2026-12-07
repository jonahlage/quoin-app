import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodeLayout, encodeLayout, type LayoutResult } from "../src/yard-layout.ts";

export const YARD_BODY_LIMIT = 256 * 1024;

export function yardLayoutPath(webRoot: string): string {
  const layouts = path.resolve(webRoot, "layouts");
  const file = path.resolve(layouts, "yard.json");
  if (path.relative(layouts, file) !== "yard.json") {
    throw new Error("Refusing to touch a file other than the yard layout.");
  }
  return file;
}

export function readYardLayout(webRoot: string): LayoutResult {
  const file = yardLayoutPath(webRoot);
  if (!existsSync(file)) {
    return { ok: true, pieces: [], terrain: null, cabin: true };
  }
  const text = readFileSync(file, "utf8");
  if (text.length > YARD_BODY_LIMIT) {
    return { ok: false, error: "That layout is too big." };
  }
  try {
    return decodeLayout(JSON.parse(text));
  } catch {
    return { ok: false, error: "The layout file is not a layout." };
  }
}

export function writeYardLayout(webRoot: string, body: string): LayoutResult {
  if (body.length > YARD_BODY_LIMIT) {
    return { ok: false, error: "That layout is too big." };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { ok: false, error: "The layout file is not a layout." };
  }
  const decoded = decodeLayout(parsed);
  if (!decoded.ok) {
    return decoded;
  }
  const file = yardLayoutPath(webRoot);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, encodeLayout(decoded.pieces, decoded.terrain, decoded.cabin), "utf8");
  return decoded;
}
