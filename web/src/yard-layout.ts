import { acceptPieces, isPieceId } from "./builder-pieces.ts";
import type { PlacedPiece, Vec3 } from "./builder-place.ts";
import { HEIGHT_MAX, HEIGHT_MIN, TERRAIN_N, terrainEdited, type GroundKind, type Terrain } from "./terrain.ts";

const MAX_PIECES = 400;
const LIMIT = 500;

/**
 * A decoded yard file, or the reason it was rejected.
 */
export type LayoutResult =
  | { ok: true; pieces: PlacedPiece[]; terrain: Terrain | null; cabin: boolean }
  | { ok: false; error: string };

/**
 * Three finite numbers within the layout limit, or null.
 */
function vec3(value: unknown): Vec3 | null {
  if (!Array.isArray(value) || value.length !== 3) {
    return null;
  }
  const numbers: number[] = [];
  for (const item of value) {
    if (typeof item !== "number" || !Number.isFinite(item) || Math.abs(item) > LIMIT) {
      return null;
    }
    numbers.push(item);
  }
  return [numbers[0] ?? 0, numbers[1] ?? 0, numbers[2] ?? 0];
}

/**
 * Parses a saved yard. Rejects an unknown piece, a bad transform, bad ground, or too many
 * pieces.
 */
export function decodeLayout(raw: unknown): LayoutResult {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "The layout file is not a layout." };
  }
  const pieces = (raw as { pieces?: unknown }).pieces;
  if (!Array.isArray(pieces)) {
    return { ok: false, error: "The layout file is not a layout." };
  }
  if (pieces.length > MAX_PIECES) {
    return { ok: false, error: "That layout has too many pieces." };
  }
  const out: PlacedPiece[] = [];
  for (const item of pieces) {
    if (!item || typeof item !== "object") {
      return { ok: false, error: "A piece in the layout is missing." };
    }
    const row = item as { type?: unknown; position?: unknown; rotation?: unknown; scale?: unknown };
    if (typeof row.type !== "string" || !isPieceId(row.type)) {
      return { ok: false, error: "The layout has a piece this builder does not know." };
    }
    const position = vec3(row.position);
    const rotation = vec3(row.rotation);
    const scale = vec3(row.scale);
    if (!position || !rotation || !scale) {
      return { ok: false, error: "A piece has a bad position." };
    }
    if (scale.some((part) => part <= 0 || part > 20)) {
      return { ok: false, error: "A piece has a bad size." };
    }
    out.push({ type: row.type, position, rotation, scale });
  }
  const terrain = decodeTerrain((raw as { terrain?: unknown }).terrain);
  if (terrain === "bad") {
    return { ok: false, error: "The ground in the layout is bad." };
  }
  const cabin = decodeCabin((raw as { cabin?: unknown }).cabin);
  if (cabin === "bad") {
    return { ok: false, error: "The layout file is not a layout." };
  }
  return { ok: true, pieces: acceptPieces([], out), terrain, cabin };
}

/**
 * Missing means the cabin stays. A boolean is kept. Anything else is bad.
 */
function decodeCabin(value: unknown): boolean | "bad" {
  if (value === undefined) {
    return true;
  }
  if (value === true || value === false) {
    return value;
  }
  return "bad";
}

/**
 * Heights, paint, and an optional water line. Null when the file has no ground. Bad when
 * the arrays are not numbers and paint kinds.
 */
function decodeTerrain(value: unknown): Terrain | null | "bad" {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "object") {
    return "bad";
  }
  const row = value as { heights?: unknown; paint?: unknown };
  if (!Array.isArray(row.heights) || !Array.isArray(row.paint)) {
    return "bad";
  }
  const heights: number[] = [];
  for (const item of row.heights) {
    if (typeof item !== "number" || !Number.isFinite(item) || item < HEIGHT_MIN || item > HEIGHT_MAX) {
      return "bad";
    }
    heights.push(item);
  }
  const paint: GroundKind[] = [];
  for (const item of row.paint) {
    if (item !== "grass" && item !== "dirt" && item !== "stone" && item !== "snow" && item !== "path" && item !== "water") {
      return "bad";
    }
    paint.push(item);
  }
  const rawLevel = (row as { waterLevel?: unknown }).waterLevel;
  let waterLevel = 0;
  if (rawLevel !== undefined) {
    if (typeof rawLevel !== "number" || !Number.isFinite(rawLevel) || rawLevel < -8 || rawLevel > 8) {
      return "bad";
    }
    waterLevel = rawLevel;
  }
  return fitSavedTerrain(heights, paint, waterLevel);
}

const SAVED_YARD = 32;

/**
 * Accepts a grid of the current size, or centres an older 32-cell yard inside it.
 */
function fitSavedTerrain(heights: number[], paint: GroundKind[], waterLevel: number): Terrain | "bad" {
  const verts = (TERRAIN_N + 1) * (TERRAIN_N + 1);
  const cells = TERRAIN_N * TERRAIN_N;
  if (heights.length === verts && paint.length === cells) {
    return { heights, paint, waterLevel };
  }
  const oldVerts = (SAVED_YARD + 1) * (SAVED_YARD + 1);
  const oldCells = SAVED_YARD * SAVED_YARD;
  if (heights.length !== oldVerts || paint.length !== oldCells || TERRAIN_N <= SAVED_YARD || (TERRAIN_N - SAVED_YARD) % 2 !== 0) {
    return "bad";
  }
  const shift = (TERRAIN_N - SAVED_YARD) / 2;
  const nextHeights = Array<number>(verts).fill(0);
  const nextPaint = Array<GroundKind>(cells).fill("grass");
  const oldSpan = SAVED_YARD + 1;
  const newSpan = TERRAIN_N + 1;
  for (let iz = 0; iz <= SAVED_YARD; iz += 1) {
    for (let ix = 0; ix <= SAVED_YARD; ix += 1) {
      nextHeights[(iz + shift) * newSpan + (ix + shift)] = heights[iz * oldSpan + ix] ?? 0;
    }
  }
  for (let iz = 0; iz < SAVED_YARD; iz += 1) {
    for (let ix = 0; ix < SAVED_YARD; ix += 1) {
      nextPaint[(iz + shift) * TERRAIN_N + (ix + shift)] = paint[iz * SAVED_YARD + ix] ?? "grass";
    }
  }
  return { heights: nextHeights, paint: nextPaint, waterLevel };
}

/**
 * JSON for the pieces. Terrain is included only when it differs from a blank yard, and the
 * cabin flag only when the cabin is hidden.
 */
export function encodeLayout(pieces: readonly PlacedPiece[], terrain?: Terrain | null, cabin = true): string {
  const body: {
    pieces: readonly PlacedPiece[];
    terrain?: { heights: number[]; paint: GroundKind[]; waterLevel?: number };
    cabin?: false;
  } = {
    pieces,
  };
  if (terrain && terrainEdited(terrain)) {
    body.terrain = {
      heights: terrain.heights.map((height) => Math.round(height * 1000) / 1000),
      paint: terrain.paint,
    };
    if (Math.abs(terrain.waterLevel) > 0.0001) {
      body.terrain.waterLevel = Math.round(terrain.waterLevel * 1000) / 1000;
    }
  }
  if (!cabin) {
    body.cabin = false;
  }
  return JSON.stringify(body, null, 2) + "\n";
}
