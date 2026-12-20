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
 * The next snap size after T.
 *
 * `current` is the snap size now. Returns the next of full, half, quarter, and
 * off, then back to full. An unknown size falls back to full. Does not change
 * the yard.
 */
export function nextSnapMode(current: SnapMode): SnapMode {
  const index = SNAP_ORDER.indexOf(current);
  return SNAP_ORDER[(index + 1) % SNAP_ORDER.length] ?? "full";
}

/**
 * The meters for a snap size.
 *
 * `mode` is full, half, quarter, or off. Returns the full place grid, half of
 * it, a quarter of it, or null when snap is off so a position can stay off the
 * grid. Does not snap a point.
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
 * The step a move arrow should use.
 *
 * `mode` is the current snap size and `shiftHeld` is whether Shift is down.
 * Returns null while Shift is held, so the piece can move freely, and the
 * snap size otherwise. Off stays off. Does not move a piece.
 */
export function dragSnapStep(mode: SnapMode, shiftHeld: boolean): number | null {
  if (shiftHeld) {
    return null;
  }
  return snapStep(mode);
}

/**
 * The words on the snap control.
 *
 * `mode` is the current snap size. Returns `Snap off` or `Snap` plus the step
 * in meters, so the size is visible without opening the keys sheet. Does not
 * change snap.
 */
export function snapLabel(mode: SnapMode): string {
  const step = snapStep(mode);
  if (step === null) {
    return "Snap off";
  }
  return `Snap ${step} m`;
}

/**
 * The line after snap changes.
 *
 * `mode` is the snap size just chosen. Returns the snap label with a period,
 * so the last note does not stay in place. Does not change snap.
 */
export function snapLine(mode: SnapMode): string {
  return `${snapLabel(mode)}.`;
}

/**
 * Round one axis onto a step, to a millimeter.
 *
 * `value` is the axis and `step` is the snap size, or null to keep the value
 * to a millimeter instead of pulling it onto the full grid. Returns the
 * rounded value, with a negative zero turned into zero. A step that is not
 * greater than zero is treated as no step. Does not move a piece.
 */
export function snapAxis(value: number, step: number | null): number {
  // Snap to the step first, then clean the millimeter so a half-meter grid
  // does not keep binary dust. No step, or a step that is not positive, only
  // rounds to a millimeter.
  const next = step === null || !(step > 0)
    ? Math.round(value * 1000) / 1000
    : Math.round(Math.round(value / step) * step * 1000) / 1000;
  return Object.is(next, -0) ? 0 : next;
}

/**
 * The size and division count a grid helper needs.
 *
 * `spanMeters` is the yard span and `step` is the place step, defaulting to
 * the full grid. Returns that span and at least one division. Does not draw
 * the grid.
 */
export function snapGridLines(spanMeters: number, step = GRID_METERS): { size: number; divisions: number } {
  return {
    size: spanMeters,
    divisions: Math.max(1, Math.round(spanMeters / step)),
  };
}

/**
 * Pull a ground point onto the place grid.
 *
 * `x` and `z` are the ground point and `grid` is the step, defaulting to the
 * full place grid. Returns the snapped point, cleaned to a millimeter,
 * including a negative zero. Does not place a piece.
 */
export function snapToGrid(x: number, z: number, grid = GRID_METERS): { x: number; z: number } {
  /**
   * Round one axis onto the grid, to a millimeter, and turn a negative zero
   * into zero.
   *
   * `value` is the axis. Returns the snapped value. Does not change the other
   * axis.
   */
  const step = (value: number) => {
    const next = Math.round(Math.round(value / grid) * grid * 1000) / 1000;
    return Object.is(next, -0) ? 0 : next;
  };
  return { x: step(x), z: step(z) };
}

/**
 * Where a ray meets the ground.
 *
 * `origin` is the ray start, `direction` is the ray direction, and `groundY`
 * is the ground height, defaulting to zero. Returns the ground x and z, or
 * null when the ray is not aimed downward or the ground is behind it. Does
 * not place a piece.
 */
export function groundHit(origin: Point, direction: Point, groundY = 0): { x: number; z: number } | null {
  // A ray that is level or aimed up never meets the ground in front of the
  // camera, and a hit behind the origin is not a click on the yard.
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
 * The height a new piece uses.
 *
 * `supportTop` is the top of a clicked build, or null for empty ground,
 * `pieceBase` is how far the piece bottom sits below the origin, and
 * `groundY` is the ground height. Returns the ground height on empty ground,
 * or the origin height that rests the bottom on that build's top, cleaned to
 * a millimeter. Does not place a piece.
 */
export function placeHeight(supportTop: number | null, pieceBase: number, groundY: number): number {
  if (supportTop === null) {
    return groundY;
  }
  // The origin sits pieceBase above the bottom, so the origin has to rise by
  // that much for the bottom to rest on the build.
  const y = Math.round((supportTop - pieceBase) * 1000) / 1000;
  return Object.is(y, -0) ? 0 : y;
}

/**
 * Build a placed piece on a ground hit.
 *
 * `type` is the catalog id, `hit` is the ground point, `groundY` is the
 * height, `snap` is whether to pull onto a grid, and `step` is that grid,
 * defaulting to the full place grid. Returns a piece facing forward at its
 * natural size. Without snap the point is kept to a millimeter. Throws when
 * the id is unknown. Does not add the piece to the yard.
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
  // Snap uses the given step. Without snap, snapAxis with a null step still
  // keeps the point to a millimeter.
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
