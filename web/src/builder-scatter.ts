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
 * A seeded random sequence in the range zero to one. Scatter uses it so the same seed
 * always jitters a stamp the same way.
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
 * Jitters a stamp within the spacing, spins it through a full turn, and picks a size
 * from three quarters of the piece to about a third larger.
 */
export function scatterSample(seed: number, x: number, z: number, spacing: number): ScatterSample {
  const random = mulberry32(seed);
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
 * True when a point stays clear of pieces already placed, using most of the spacing as
 * the gap, so a stroke does not pile copies together.
 */
export function farEnough(
  x: number,
  z: number,
  occupied: readonly { x: number; z: number }[],
  spacing: number,
): boolean {
  const gap = Math.max(0, spacing) * 0.85;
  return occupied.every((point) => Math.hypot(point.x - x, point.z - z) >= gap);
}
