/**
 * Where the hover light sits this frame.
 *
 * `current` is where the light is now. `target` is the roll it should light.
 * `k` is how far it moves toward that target, from 0 to 1. Returns the blended
 * point. A partial step eases across, so a lit light does not jump onto the
 * next roll. A full step lands on the target. Does not move the light itself.
 */
export function hoverLightAt(
  current: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  k: number,
): { x: number; y: number; z: number } {
  const t = Math.min(1, Math.max(0, k));
  // Straight lerp on each axis. The caller already chose k, so a small k is
  // the ease that keeps the glow from snapping to the next cubby.
  return {
    x: current.x + (target.x - current.x) * t,
    y: current.y + (target.y - current.y) * t,
    z: current.z + (target.z - current.z) * t,
  };
}
