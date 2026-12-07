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
 * A point along the grab from one place to another. The ends sit exactly on the
 * start and the destination, and the middle lifts so the roll reads as picked
 * up.
 */
export function carryPoint(k: number, from: CarryPoint, to: CarryPoint): CarryPoint {
  const t = k < 0 ? 0 : k > 1 ? 1 : k;
  if (t === 0) {
    return { x: from.x, y: from.y, z: from.z };
  }

  if (t === 1) {
    return { x: to.x, y: to.y, z: to.z };
  }

  const lift = Math.sin(t * Math.PI) * 0.45;
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t + lift,
    z: from.z + (to.z - from.z) * t,
  };
}
