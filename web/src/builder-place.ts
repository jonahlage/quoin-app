import { isPieceId, type PieceId } from "./builder-pieces.ts";

/** Three numbers for a position, rotation, or scale, stored as x, then y, then z. */
export type Vec3 = [number, number, number];

/**
 * A piece sitting in the yard: which catalog id it is, and where it is placed, turned,
 * and scaled.
 */
export type PlacedPiece = {
  type: PieceId;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
};

type Point = { x: number; y: number; z: number };

export const GRID_METERS = 0.5;

/** One snap size: the full place grid, half of it, a quarter of it, or none. */
export type SnapMode = "full" | "half" | "quarter" | "off";

const SNAP_ORDER: readonly SnapMode[] = ["full", "half", "quarter", "off"];

/**
 * The next snap size. T walks the full grid, then half, then a quarter, then off,
 * and back to the full grid.
 */
export function nextSnapMode(current: SnapMode): SnapMode {
  const index = SNAP_ORDER.indexOf(current);
  return SNAP_ORDER[(index + 1) % SNAP_ORDER.length] ?? "full";
}

/**
 * The meters for a snap size. Off has no step, so a position can stay off the grid.
 * Half and quarter are fractions of the full place grid.
 */
export function snapStep(mode: SnapMode): number | null {
  if (mode === "off") {
    return null;
  }
  if (mode === "half") {
    return GRID_METERS / 2;
  }
  if (mode === "quarter") {
    return GRID_METERS / 4;
  }
  return GRID_METERS;
}

/**
 * The step a move arrow should use. Shift ignores the current snap so the piece
 * can move freely. Releasing shift uses the snap size again. Off stays off.
 */
export function dragSnapStep(mode: SnapMode, shiftHeld: boolean): number | null {
  if (shiftHeld) {
    return null;
  }
  return snapStep(mode);
}

/**
 * The words on the snap control, so the current size is visible without opening
 * the keys sheet.
 */
export function snapLabel(mode: SnapMode): string {
  const step = snapStep(mode);
  if (step === null) {
    return "Snap off";
  }
  return `Snap ${step} m`;
}

/**
 * Rounds one axis onto a step, to a millimeter. A missing step keeps the value to
 * a millimeter instead of pulling it onto the full grid.
 */
export function snapAxis(value: number, step: number | null): number {
  const next = step === null || !(step > 0)
    ? Math.round(value * 1000) / 1000
    : Math.round(Math.round(value / step) * step * 1000) / 1000;
  return Object.is(next, -0) ? 0 : next;
}

/**
 * The size and division count a grid helper needs to cover a span at the place step.
 * There is always at least one division.
 */
export function snapGridLines(spanMeters: number, step = GRID_METERS): { size: number; divisions: number } {
  return {
    size: spanMeters,
    divisions: Math.max(1, Math.round(spanMeters / step)),
  };
}

/**
 * Pulls a ground point onto the place grid and cleans the rounding, including a
 * negative zero.
 */
export function snapToGrid(x: number, z: number, grid = GRID_METERS): { x: number; z: number } {
  /** Rounds one axis onto the grid, to a millimeter, and turns a negative zero into zero. */
  const step = (value: number) => {
    const next = Math.round(Math.round(value / grid) * grid * 1000) / 1000;
    return Object.is(next, -0) ? 0 : next;
  };
  return { x: step(x), z: step(z) };
}

/**
 * A ray hits the ground only when it is aimed downward and the ground is in front of
 * it.
 */
export function groundHit(origin: Point, direction: Point, groundY = 0): { x: number; z: number } | null {
  if (direction.y >= -1e-8) {
    return null;
  }
  const t = (groundY - origin.y) / direction.y;
  if (t < 0) {
    return null;
  }
  return {
    x: origin.x + direction.x * t,
    z: origin.z + direction.z * t,
  };
}

/**
 * The height a new piece uses. A clicked build lifts the piece so its bottom rests
 * on that build's top. pieceBase is how far that bottom sits below the origin, and
 * is zero when the origin is the bottom. Empty ground keeps the ground height.
 */
export function placeHeight(supportTop: number | null, pieceBase: number, groundY: number): number {
  if (supportTop === null) {
    return groundY;
  }
  const y = Math.round((supportTop - pieceBase) * 1000) / 1000;
  return Object.is(y, -0) ? 0 : y;
}

/**
 * Builds a placed piece on a ground hit, at the given height, facing forward and at
 * its natural size. Snap uses the given step, or the full grid when the step is left
 * out. Without snap the point is kept to a millimeter. An unknown id throws.
 */
export function placePiece(
  type: string,
  hit: { x: number; z: number },
  groundY = 0,
  snap = true,
  step = GRID_METERS,
): PlacedPiece {
  if (!isPieceId(type)) {
    throw new Error("Unknown piece.");
  }
  const snapped = snap
    ? { x: snapAxis(hit.x, step), z: snapAxis(hit.z, step) }
    : { x: snapAxis(hit.x, null), z: snapAxis(hit.z, null) };
  return {
    type,
    position: [snapped.x, groundY, snapped.z],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  };
}
