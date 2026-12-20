/**
 * One scattered stamp: a jittered ground point, a yaw, and a size near the piece's
 * own.
 */
export type ScatterSample = {
  x: number;
  z: number;
  yaw: number;
  scale: number;
};

/**
 * A seeded random sequence in the range zero to one.
 *
 * `seed` is the stamp seed. Returns a function that yields the next fraction.
 * Scatter uses it so the same seed always jitters a stamp the same way. The
 * returned function updates its own state and does not touch the yard.
 */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Jitter one scatter stamp around a brush point.
 *
 * `seed` picks the jitter, `x` and `z` are the brush point, and `spacing` is
 * the scatter gap. Returns a ground point within 35 percent of the spacing, a
 * yaw through a full turn, and a size from three quarters of the piece to
 * about a third larger. A negative spacing is treated as zero. Does not place
 * a piece.
 */
export function scatterSample(seed: number, x: number, z: number, spacing: number): ScatterSample {
  const random = mulberry32(seed);
  // Keep the jitter inside the brush so a stamp stays near the stroke, and
  // pick the size first so later draws still match the same seed.
  const jitter = Math.max(0, spacing) * 0.35;
  const scale = 0.75 + random() * 0.6;
  return {
    x: x + (random() * 2 - 1) * jitter,
    z: z + (random() * 2 - 1) * jitter,
    yaw: random() * Math.PI * 2,
    scale,
  };
}

/**
 * The line after scatter is armed or put away.
 *
 * `on` is true when scatter just became ready. Returns the note that replaces
 * the last one, so the lit button is named in words. Does not arm scatter.
 */
export function scatterArmLine(on: boolean): string {
  return on ? "Scatter is ready." : "Scatter is off.";
}

/**
 * Whether a scatter point stays clear of pieces already placed.
 *
 * `x` and `z` are the candidate point, `occupied` is the pieces already down,
 * and `spacing` is the scatter gap. Returns true when every occupied point is
 * at least 85 percent of the spacing away, so a stroke does not pile copies
 * together. A negative spacing is treated as zero. Does not move a piece.
 */
export function farEnough(
  x: number,
  z: number,
  occupied: readonly { x: number; z: number }[],
  spacing: number,
): boolean {
  // Most of the spacing is the gap. A full spacing would leave holes, and a
  // smaller gap would let copies sit on top of each other.
  const gap = Math.max(0, spacing) * 0.85;
  return occupied.every((point) => Math.hypot(point.x - x, point.z - z) >= gap);
}
