import { placedPoint, ROOM } from "./hall-frame.ts";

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
 * handmade desk.
 *
 * `pieces` is the saved yard. Returns the first piece whose type is table, or
 * null. Later tables never get this far; the layout keeps one. Does not
 * change the yard.
 */
export function findPlacedTable(pieces: readonly PlacedTable[]): PlacedTable | null {
  return pieces.find((piece) => piece.type === "table") ?? null;
}

/**
 * True when the table's floor point is inside the handmade cabin.
 *
 * `piece` is the saved table. Uses only its x and z, against the inner wall
 * faces. A table on a wall face, or out in the yard, does not count. Returns
 * false for those. Does not move the table.
 */
export function tableInsideCabin(piece: PlacedTable): boolean {
  const x = piece.position[0];
  const z = piece.position[2];
  // Strict inequalities keep a table sitting on a wall from counting as
  // inside, so a yard table against the cabin does not steal the desk.
  return x > ROOM.west && x < ROOM.east && z > ROOM.back && z < ROOM.front;
}

/**
 * The writing desk for a saved yard.
 *
 * `pieces` is the saved yard. Returns the handmade origin pose when there is
 * no table, or when the table is outside the cabin. A table inside the
 * handmade cabin moves the desk. A table out in the yard stays furniture, so
 * the desk stays where the cabin built it. Does not change the yard.
 */
export function deskFrame(pieces: readonly PlacedTable[]): WritingFrame {
  const placed = findPlacedTable(pieces);
  if (!placed || !tableInsideCabin(placed)) {
    return writingFrame(null);
  }
  return writingFrame(placed);
}

/**
 * The desk pose for a placed table.
 *
 * `piece` is the table, or null for the handmade desk. Returns the origin
 * with no turn when there is no table. Otherwise returns the table's position
 * and its rotation y, the same yaw the door uses, so the page stays flat.
 * Does not move any mesh.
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
 * A point on the writing desk, in world space.
 *
 * `frame` is the desk pose. `local` is a point in the desk's own frame, with
 * y measured up from the desk floor. Returns the world point. Yaw 0 and a
 * desk at the origin leave the point where the handmade cabin put it. Does
 * not move any mesh.
 */
export function framePoint(
  frame: WritingFrame,
  local: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  // Floor placement uses the shared yaw, so the desk and the door stay in
  // one frame. Height is added after, because yaw does not tilt the page.
  const floor = placedPoint({ x: frame.x, z: frame.z }, frame.yaw, { x: local.x, z: local.z });
  return { x: floor.x, y: frame.y + local.y, z: floor.z };
}
