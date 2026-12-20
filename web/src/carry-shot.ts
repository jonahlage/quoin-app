import { smoothstep } from "./hall-frame.ts";

// The grab arc. k 0 is still in the cubby (or on the table). k 1 is the destination.
// The middle lifts so the roll reads as picked up, not slid through the furniture.

/**
 * A point in the room, used as one end of the grab that carries a roll.
 */
export type CarryPoint = {
  x: number;
  y: number;
  z: number;
};

/**
 * A point along the grab from one place to another.
 *
 * `k` is progress from 0 at the start to 1 at the destination. `from` is where
 * the roll sits now. `to` is where it is going. Returns a point whose ends sit
 * exactly on those places. The middle lifts so the roll reads as picked up,
 * and the move eases so it does not start or stop with a jerk. Does not move
 * any mesh.
 */
export function carryPoint(k: number, from: CarryPoint, to: CarryPoint): CarryPoint {
  const t = smoothstep(k);
  if (t === 0) {
    return { x: from.x, y: from.y, z: from.z };
  }

  if (t === 1) {
    return { x: to.x, y: to.y, z: to.z };
  }

  // A half-sine peaks at the midpoint, so the roll clears the furniture
  // instead of sliding through the shelf or the table.
  const lift = Math.sin(t * Math.PI) * 0.45;
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t + lift,
    z: from.z + (to.z - from.z) * t,
  };
}
