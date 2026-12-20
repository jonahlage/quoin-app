import { smoothstep } from "./hall-frame.ts";

// Two full end-over-end turns, so the coin leaves its face and lands on it.
const FLIP_TURNS = Math.PI * 4;

/**
 * A coin in the air. Height is above the table. The rotation lands on the
 * resting face.
 */
export type CoinFlip = {
  height: number;
  x: number;
  y: number;
  z: number;
};

/**
 * Where a coin is during a flip.
 *
 * `k` is progress from 0 at rest to 1 back on the table. `restYaw` is the yaw
 * the coin already had, so the landing keeps that face toward the sitter.
 * Returns height above the table and the three rotation axes. k 0 and k 1 sit
 * on the resting face. The middle is in the air, turning end over end, with a
 * little yaw so the face catches the light. The turn eases, so it does not
 * start or stop with a jerk. Does not move any mesh.
 */
export function coinFlip(k: number, restYaw: number): CoinFlip {
  const t = Math.min(1, Math.max(0, k));
  // Height, yaw, and the small z tilt all follow the same half-sine, so they
  // are zero on the table and largest at the top of the toss.
  const wobble = t === 0 || t === 1 ? 0 : Math.sin(t * Math.PI);
  return {
    height: wobble * 0.62,
    // Two full turns land the same face down. The eased clock keeps the spin
    // from starting or stopping with a jerk.
    x: FLIP_TURNS * smoothstep(t),
    y: restYaw + wobble * 0.35,
    z: wobble * 0.12,
  };
}
