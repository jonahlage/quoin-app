export const NIGHT_STORAGE = "quoin-builder-night";

/**
 * Decide whether night should start on.
 *
 * `stored` is the value this browser saved, or null when nothing was saved.
 * Returns true only when that value is exactly `on`. A missing value is
 * daylight. Does not read or write storage.
 */
export function nightOn(stored: string | null): boolean {
  return stored === "on";
}

/**
 * The storage value for night.
 *
 * `on` is whether night should stay on for the next visit. Returns `on` or
 * `off`. Does not write storage.
 */
export function nightValue(on: boolean): string {
  return on ? "on" : "off";
}

/**
 * The line after night is switched.
 *
 * `on` is true when night just came on. Returns the note that names the sky.
 * Opening the builder stays quiet, so only a click or the N key uses this.
 * Does not change the sky.
 */
export function nightLine(on: boolean): string {
  return on ? "Night." : "Day.";
}

/** The sky color, fog color, moonlight, and star count for one time of day. */
export type NightLook = {
  background: number;
  fog: number;
  moonlight: number;
  stars: number;
};

/**
 * The sky, fog, moonlight, and star count for day or night.
 *
 * `on` is true for night. Returns a dark sky with stars and stronger
 * moonlight, or the pale blue yard with the stars hidden. Does not change
 * the scene.
 */
export function nightLook(on: boolean): NightLook {
  if (on) {
    return { background: 0x0b1020, fog: 0x12182a, moonlight: 1.2, stars: 180 };
  }
  return { background: 0x6a8aaa, fog: 0x6a8aaa, moonlight: 0.35, stars: 0 };
}

/**
 * Place stars on the upper part of a dome.
 *
 * `count` is how many stars to place and `radius` is the dome radius. Returns
 * packed x, y, z positions. The seed is fixed, so the night sky does not
 * reshuffle between visits. Does not add the stars to a scene.
 */
export function starField(count: number, radius: number): Float32Array {
  const positions = new Float32Array(count * 3);
  let seed = 17;
  /**
   * Advance the fixed star seed and return the next fraction.
   *
   * Takes no parameters. Returns a value from zero up to one, in the same
   * order every visit. Updates the closed-over seed.
   */
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < count; i += 1) {
    const theta = rand() * Math.PI * 2;
    // Keep stars on the upper dome. A rise of at least 0.25 leaves the yard
    // horizon clear, and the ring radius follows from that height.
    const rise = 0.25 + rand() * 0.75;
    const ring = Math.sqrt(Math.max(0, 1 - rise * rise));
    positions[i * 3] = radius * ring * Math.cos(theta);
    positions[i * 3 + 1] = radius * rise;
    positions[i * 3 + 2] = radius * ring * Math.sin(theta);
  }
  return positions;
}
