import { placedPoint } from "./hall-frame.ts";

/**
 * A saved piece the writing desk can sit on. The cabin already loaded this
 * transform with the rest of the yard.
 */
export type PlacedTable = {
  type: string;
  position: readonly [number, number, number];
  rotation: readonly [number, number, number];
};

/**
 * Where the writing desk sits. No placed table keeps the handmade desk at the
 * origin with no turn, which is how the cabin writes today.
 */
export type WritingFrame = {
  x: number;
  y: number;
  z: number;
  yaw: number;
};

/**
 * The table in the saved layout, or null when the cabin still uses the
 * handmade desk. Later tables never get this far; the layout keeps one.
 */
export function findPlacedTable(pieces: readonly PlacedTable[]): PlacedTable | null {
  return pieces.find((piece) => piece.type === "table") ?? null;
}

/**
 * The desk pose for a placed table. The turn is the piece's rotation y, the
 * same yaw the door uses, so the page stays flat. No table leaves the pose at
 * the origin.
 */
export function writingFrame(piece: PlacedTable | null): WritingFrame {
  if (!piece) {
    return { x: 0, y: 0, z: 0, yaw: 0 };
  }

  return {
    x: piece.position[0],
    y: piece.position[1],
    z: piece.position[2],
    yaw: piece.rotation[1],
  };
}

/**
 * A point on the writing desk, in world space. Yaw 0 and a desk at the origin
 * leave the point where the handmade cabin put it.
 */
export function framePoint(
  frame: WritingFrame,
  local: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const floor = placedPoint({ x: frame.x, z: frame.z }, frame.yaw, { x: local.x, z: local.z });
  return { x: floor.x, y: frame.y + local.y, z: floor.z };
}
