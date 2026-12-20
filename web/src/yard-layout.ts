import { acceptPieces, isPieceId } from "./builder-pieces.ts";
import type { PlacedPiece, Vec3 } from "./builder-place.ts";
import { HEIGHT_MAX, HEIGHT_MIN, TERRAIN_N, terrainEdited, type GroundKind, type Terrain } from "./terrain.ts";

const MAX_PIECES = 400;
const LIMIT = 500;

/**
 * A decoded yard file, or the reason it was rejected.
 */
export type LayoutResult =
  | { ok: true; pieces: PlacedPiece[]; terrain: Terrain | null; cabin: boolean; lanterns: boolean }
  | { ok: false; error: string };

/**
 * Three finite numbers within the layout limit, or null.
 *
 * `value` is the raw field from the file. Returns a triple when it is three
 * finite numbers whose absolute value is at most LIMIT, or null otherwise.
 * Does not change the input.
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
 * Parses a saved yard. Rejects an unknown piece, a bad transform, bad ground,
 * or too many pieces.
 *
 * `raw` is the parsed JSON. Returns the pieces, terrain, cabin flag, and
 * lantern flag, or the reason the file was rejected. Does not write the
 * file. Pieces go through acceptPieces so a second table is dropped.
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
    // A zero or negative scale would collapse the mesh, and 20 is already huge.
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
  const lanterns = keptLanterns((raw as { lanterns?: unknown }).lanterns);
  return { ok: true, pieces: acceptPieces([], out), terrain, cabin, lanterns };
}

/**
 * True only when the file says the automatic lanterns were already placed.
 *
 * `value` is the raw lanterns field. Returns true only for the boolean true.
 * Anything else means they still need to be added once. Does not change
 * the input.
 */
function keptLanterns(value: unknown): boolean {
  return value === true;
}

/**
 * Missing means the cabin stays. A boolean is kept. Anything else is bad.
 *
 * `value` is the raw cabin field. Returns true when the field is missing or
 * true, false when it is false, or "bad" for any other value. Does not
 * change the input.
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
 * Heights, paint, and an optional water line. Null when the file has no ground.
 * Bad when the arrays are not numbers and paint kinds.
 *
 * `value` is the raw terrain field. Returns the fitted terrain, null when
 * the field is missing, or "bad" when a height, paint kind, or water line
 * is out of range. Does not change the input. An older 32-cell yard is
 * centred on the current grid.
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
    // The builder slider only reaches -2..2; the file may still hold a wider saved line.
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
 *
 * `heights` are the saved corner heights. `paint` is the saved cell paint.
 * `waterLevel` is the saved water line. Returns the current-size terrain,
 * or "bad" when the arrays match neither the current grid nor an older
 * 32-cell yard that can sit in the middle. Does not change the input
 * arrays. The extra ring around an older yard stays flat grass.
 */
function fitSavedTerrain(heights: number[], paint: GroundKind[], waterLevel: number): Terrain | "bad" {
  const verts = (TERRAIN_N + 1) * (TERRAIN_N + 1);
  const cells = TERRAIN_N * TERRAIN_N;
  if (heights.length === verts && paint.length === cells) {
    return { heights, paint, waterLevel };
  }
  const oldVerts = (SAVED_YARD + 1) * (SAVED_YARD + 1);
  const oldCells = SAVED_YARD * SAVED_YARD;
  // The current yard must be larger, and the leftover cells must split evenly
  // so the old yard sits in the middle rather than against one edge.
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
 * JSON for the pieces. Terrain is included only when it differs from a blank
 * yard, and the cabin flag only when the cabin is hidden. The lantern flag is
 * written once the automatic lanterns have been placed, so a later save does
 * not put a deleted lantern back.
 *
 * `pieces` are the placements to write. `terrain` is the ground, omitted
 * when it is missing or still blank. `cabin` defaults to true. `lanterns`
 * defaults to false. Returns pretty JSON with a trailing newline. Heights
 * and a non-zero water line are rounded to millimetres. Does not write
 * the file.
 */
export function encodeLayout(
  pieces: readonly PlacedPiece[],
  terrain?: Terrain | null,
  cabin = true,
  lanterns = false,
): string {
  const body: {
    pieces: readonly PlacedPiece[];
    terrain?: { heights: number[]; paint: GroundKind[]; waterLevel?: number };
    cabin?: false;
    lanterns?: true;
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
  if (lanterns) {
    body.lanterns = true;
  }
  return JSON.stringify(body, null, 2) + "\n";
}

/**
 * The line when Import opens the file question. The yard stays until a file
 * is chosen, and this says so instead of leaving the last note.
 *
 * Takes no parameters. Returns that line. Does not open a file or change
 * the yard.
 */
export function layoutFileLine(): string {
  return "Choose a layout file.";
}
