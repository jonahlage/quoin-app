export const NIGHT_STORAGE = "quoin-builder-night";

/** Night stays on only when this browser stored it as on. A missing value is daylight. */
export function nightOn(stored: string | null): boolean {
  return stored === "on";
}

/** Stores night as on or off for the next visit. */
export function nightValue(on: boolean): string {
  return on ? "on" : "off";
}

/** The sky color, fog color, moonlight, and star count for one time of day. */
export type NightLook = {
  background: number;
  fog: number;
  moonlight: number;
  stars: number;
};

/**
 * Night is a dark sky with stars and stronger moonlight. Day is the pale blue yard
 * with the stars hidden.
 */
export function nightLook(on: boolean): NightLook {
  if (on) {
    return { background: 0x0b1020, fog: 0x12182a, moonlight: 1.2, stars: 180 };
  }
  return { background: 0x6a8aaa, fog: 0x6a8aaa, moonlight: 0.35, stars: 0 };
}

/**
 * Places stars on the upper part of a dome. The seed is fixed, so the night sky does
 * not reshuffle between visits.
 */
export function starField(count: number, radius: number): Float32Array {
  const positions = new Float32Array(count * 3);
  let seed = 17;
  /**
   * Advances the fixed star seed and returns the next fraction in the same order every
   * visit.
   */
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < count; i += 1) {
    const theta = rand() * Math.PI * 2;
    const rise = 0.25 + rand() * 0.75;
    const ring = Math.sqrt(Math.max(0, 1 - rise * rise));
    positions[i * 3] = radius * ring * Math.cos(theta);
    positions[i * 3 + 1] = radius * rise;
    positions[i * 3 + 2] = radius * ring * Math.sin(theta);
  }
  return positions;
}
