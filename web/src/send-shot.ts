// The seal-to-send camera. k goes from 0 (looking at the sealed scroll on the
// table) to 1 (following the raven out through the porch doors). Each part
// eases in and out, and the next part waits until the previous one is underway.

/**
 * Smooth a 0-to-1 progress so a camera move eases in and eases out.
 *
 * `k` is raw progress. Values outside 0 to 1 are clamped. Returns the eased
 * amount. Each beat of the send shot uses this, so the motion does not jerk
 * at the joins. Does not move the camera.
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
 * out through the porch, at 1.
 *
 * `k` is shot progress. Values outside 0 to 1 are clamped. Returns how far
 * look-up, pan, and follow have each gone. Look-up finishes in the first third.
 * Pan starts after a short gap so the look is underway. Follow starts later
 * still, and each beat eases in and out. Does not move the camera.
 */
export function sendPose(k: number): SendPose {
  const t = Math.min(1, Math.max(0, k));
  return {
    // Look-up owns the first 32 percent, so the camera leaves the scroll
    // before it turns toward the doors.
    lookUp: easeInOut(Math.min(1, t / 0.32)),
    // Pan waits until 34 percent, after look-up is underway, then runs for
    // 28 percent of the shot.
    pan: easeInOut(Math.min(1, Math.max(0, (t - 0.34) / 0.28))),
    // Follow waits until 58 percent, after the pan is underway, and uses the
    // rest of the shot to leave through the porch.
    follow: easeInOut(Math.min(1, Math.max(0, (t - 0.58) / 0.42))),
  };
}
