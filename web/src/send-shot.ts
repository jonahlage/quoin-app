// The seal-to-send camera. k goes from 0 (looking at the sealed scroll on the
// table) to 1 (following the raven out through the porch doors). Each part
// eases in and out, and the next part waits until the previous one is underway.

/**
 * Smooth a 0-to-1 progress so a camera move eases in and eases out. Each beat of
 * the send shot uses this, so the motion does not jerk at the joins.
 */
export function easeInOut(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
}

/**
 * How far along the send shot each camera beat is: looking up from the scroll,
 * panning toward the doors, and following the raven out.
 */
export type SendPose = {
  lookUp: number;
  pan: number;
  follow: number;
};

/**
 * Camera pose from the sealed scroll on the table, at 0, to following the raven
 * out through the porch, at 1. Look-up, pan, and follow overlap, and each beat
 * waits until the one before it is underway.
 */
export function sendPose(k: number): SendPose {
  const t = Math.min(1, Math.max(0, k));
  return {
    lookUp: easeInOut(Math.min(1, t / 0.32)),
    pan: easeInOut(Math.min(1, Math.max(0, (t - 0.34) / 0.28))),
    follow: easeInOut(Math.min(1, Math.max(0, (t - 0.58) / 0.42))),
  };
}
