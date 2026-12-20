export const TERRAIN_N = 64;
export const TERRAIN_STEP = 1;
export const TERRAIN_X0 = -TERRAIN_N / 2;
export const TERRAIN_Z0 = -TERRAIN_N / 2;

export const HEIGHT_MIN = -32;
export const HEIGHT_MAX = 32;

/**
 * What a yard cell is painted: grass, dirt, stone, snow, path, or water.
 */
export type GroundKind = "grass" | "dirt" | "stone" | "snow" | "path" | "water";
/**
 * A terrain tool. The paint tools are the ground kinds; the others change height.
 */
export type BrushKind = "raise" | "lower" | "smooth" | "flatten" | GroundKind;

/**
 * The yard ground: a height at each grid corner, a paint on each cell, and the water line.
 */
export type Terrain = {
  heights: number[];
  paint: GroundKind[];
  waterLevel: number;
};

export const GROUND_TOOLS = [
  { id: "raise", label: "Raise" },
  { id: "lower", label: "Lower" },
  { id: "smooth", label: "Smooth" },
  { id: "flatten", label: "Flatten" },
  { id: "grass", label: "Grass" },
  { id: "dirt", label: "Dirt" },
  { id: "stone", label: "Stone" },
  { id: "snow", label: "Snow" },
  { id: "path", label: "Path" },
  { id: "water", label: "Water" },
] as const;

const brushIds = new Set<string>(GROUND_TOOLS.map((tool) => tool.id));

/**
 * True when the string is one of the ground-tool ids.
 *
 * `value` is the raw tool id. Returns true when it is a known brush.
 * Does not change the tool list.
 */
export function isBrush(value: string): value is BrushKind {
  return brushIds.has(value);
}

/**
 * A flat grass yard at height 0, with the water line at 0.
 *
 * Takes no parameters. Returns a new terrain whose height grid is one
 * corner larger than the cell grid. Does not keep a previous yard.
 */
export function blankTerrain(): Terrain {
  return {
    heights: Array((TERRAIN_N + 1) * (TERRAIN_N + 1)).fill(0),
    paint: Array(TERRAIN_N * TERRAIN_N).fill("grass"),
    waterLevel: 0,
  };
}

/**
 * A copy of the heights, the paint, and the water line.
 *
 * `terrain` is the yard to copy. Returns a new terrain whose arrays are
 * separate from the original, so a later brush cannot change the source.
 * Does not change `terrain`.
 */
export function cloneTerrain(terrain: Terrain): Terrain {
  return {
    heights: terrain.heights.slice(),
    paint: terrain.paint.slice(),
    waterLevel: terrain.waterLevel,
  };
}

/**
 * A copy with the water line set, clamped to -2..2.
 *
 * `terrain` is the yard to copy. `level` is the requested water line.
 * Returns a new terrain with that line held inside the slider range.
 * Does not change `terrain` or dig the bed.
 */
export function setWaterLevel(terrain: Terrain, level: number): Terrain {
  const next = cloneTerrain(terrain);
  next.waterLevel = Math.max(-2, Math.min(2, level));
  return next;
}

/**
 * The line after the water slider moves. The number is the level it stopped on,
 * so a quiet slider does not leave the last ground note in place.
 *
 * `level` is the slider value. Returns that line, with the number rounded
 * to hundredths, or 0 when the value is not finite. Does not change the
 * terrain.
 */
export function waterLevelLine(level: number): string {
  const shown = Number.isFinite(level) ? String(Math.round(level * 100) / 100) : "0";
  return `Water level is ${shown}.`;
}

/**
 * The line after the brush size slider moves. The number is the size it stopped
 * on, so a quiet slider does not leave the last note in place.
 *
 * `size` is the slider value. Returns that line, with the number rounded
 * to hundredths, or 2 when the value is not finite. Does not change the
 * brush.
 */
export function brushSizeLine(size: number): string {
  const shown = Number.isFinite(size) ? String(Math.round(size * 100) / 100) : "2";
  return `Brush size is ${shown}.`;
}

/**
 * The line after the strength slider moves. The number is the strength it
 * stopped on, so a quiet slider does not leave the last note in place.
 *
 * `strength` is the slider value. Returns that line, with the number
 * rounded to hundredths, or 0.2 when the value is not finite. Does not
 * change the brush.
 */
export function brushStrengthLine(strength: number): string {
  const shown = Number.isFinite(strength) ? String(Math.round(strength * 100) / 100) : "0.2";
  return `Strength is ${shown}.`;
}

/**
 * True when the height, the paint, or the water line differs from a blank yard.
 *
 * `terrain` is the yard to test. Returns true when any height or the water
 * line is more than a ten-thousandth from zero, or any cell is not grass.
 * Does not change the terrain. A blank yard is saved without ground.
 */
export function terrainEdited(terrain: Terrain): boolean {
  return (
    Math.abs(terrain.waterLevel) > 0.0001 ||
    terrain.heights.some((height) => Math.abs(height) > 0.0001) ||
    terrain.paint.some((kind) => kind !== "grass")
  );
}

/**
 * Height at a world point, bilinear between the corners. Zero outside the grid.
 *
 * `terrain` is the yard. `x` and `z` are world metres. Returns the blended
 * height, or 0 when the point is off the grid. Does not change the terrain.
 * The far edge uses the last corner twice so a point on the rim still
 * samples.
 */
export function heightAt(terrain: Terrain, x: number, z: number): number {
  const fx = (x - TERRAIN_X0) / TERRAIN_STEP;
  const fz = (z - TERRAIN_Z0) / TERRAIN_STEP;
  if (fx < 0 || fz < 0 || fx > TERRAIN_N || fz > TERRAIN_N) {
    return 0;
  }
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  // On the far rim, x1 and z1 stay on the last corner instead of stepping off.
  const x1 = Math.min(TERRAIN_N, x0 + 1);
  const z1 = Math.min(TERRAIN_N, z0 + 1);
  const tx = fx - x0;
  const tz = fz - z0;
  const span = TERRAIN_N + 1;
  const h00 = terrain.heights[z0 * span + x0] ?? 0;
  const h10 = terrain.heights[z0 * span + x1] ?? 0;
  const h01 = terrain.heights[z1 * span + x0] ?? 0;
  const h11 = terrain.heights[z1 * span + x1] ?? 0;
  // Blend along x on each z edge, then blend those two edges along z.
  return h00 + (h10 - h00) * tx + (h01 + (h11 - h01) * tx - (h00 + (h10 - h00) * tx)) * tz;
}

/**
 * Keeps a height sample inside HEIGHT_MIN and HEIGHT_MAX.
 *
 * `value` is the height after a brush. Returns that height held inside the
 * yard limits. Does not change the terrain.
 */
function clampHeight(value: number): number {
  return Math.max(HEIGHT_MIN, Math.min(HEIGHT_MAX, value));
}

/**
 * Applies one brush at a point and returns a new terrain. Water digs a bed and
 * paints the cells; the other paint brushes only recolour.
 *
 * `terrain` is the yard to copy. `brush` is the tool. `x` and `z` are the
 * world point. `radius` defaults to 2 metres. `strength` defaults to 0.35.
 * `flattenTo` is the flatten target, or the height under the brush when it
 * is missing. Returns a new terrain. Does not change `terrain`. Falloff is
 * 1 at the centre and 0 at the rim, squared so the edge of the dab is soft.
 */
export function applyBrush(
  terrain: Terrain,
  brush: BrushKind,
  x: number,
  z: number,
  radius = 2,
  strength = 0.35,
  flattenTo?: number,
): Terrain {
  const next = cloneTerrain(terrain);
  if (brush === "water") {
    // The bed sits a little under the line so the water has depth to show.
    const bed = terrain.waterLevel - 0.4;
    // A weak water dab still digs, so a light stroke does not leave a dry stain.
    const dig = Math.min(1, Math.max(strength, 0.75));
    for (let iz = 0; iz < TERRAIN_N; iz += 1) {
      for (let ix = 0; ix < TERRAIN_N; ix += 1) {
        const cx = TERRAIN_X0 + (ix + 0.5) * TERRAIN_STEP;
        const cz = TERRAIN_Z0 + (iz + 0.5) * TERRAIN_STEP;
        if (Math.hypot(cx - x, cz - z) > radius) {
          continue;
        }
        next.paint[iz * TERRAIN_N + ix] = "water";
      }
    }
    const span = TERRAIN_N + 1;
    for (let iz = 0; iz <= TERRAIN_N; iz += 1) {
      for (let ix = 0; ix <= TERRAIN_N; ix += 1) {
        const vx = TERRAIN_X0 + ix * TERRAIN_STEP;
        const vz = TERRAIN_Z0 + iz * TERRAIN_STEP;
        const distance = Math.hypot(vx - x, vz - z);
        if (distance > radius) {
          continue;
        }
        const falloff = 1 - (distance / radius) ** 2;
        const index = iz * span + ix;
        const height = terrain.heights[index] ?? 0;
        // Only pull ground that still sits above the bed, so a deep hole is left alone.
        if (height > bed) {
          next.heights[index] = clampHeight(height + (bed - height) * falloff * dig);
        }
      }
    }
    return next;
  }
  if (brush === "grass" || brush === "dirt" || brush === "stone" || brush === "snow" || brush === "path") {
    for (let iz = 0; iz < TERRAIN_N; iz += 1) {
      for (let ix = 0; ix < TERRAIN_N; ix += 1) {
        const cx = TERRAIN_X0 + (ix + 0.5) * TERRAIN_STEP;
        const cz = TERRAIN_Z0 + (iz + 0.5) * TERRAIN_STEP;
        if (Math.hypot(cx - x, cz - z) > radius) {
          continue;
        }
        next.paint[iz * TERRAIN_N + ix] = brush;
      }
    }
    return next;
  }
  const span = TERRAIN_N + 1;
  for (let iz = 0; iz <= TERRAIN_N; iz += 1) {
    for (let ix = 0; ix <= TERRAIN_N; ix += 1) {
      const vx = TERRAIN_X0 + ix * TERRAIN_STEP;
      const vz = TERRAIN_Z0 + iz * TERRAIN_STEP;
      const distance = Math.hypot(vx - x, vz - z);
      if (distance > radius) {
        continue;
      }
      const falloff = 1 - (distance / radius) ** 2;
      const index = iz * span + ix;
      const height = terrain.heights[index] ?? 0;
      if (brush === "raise") {
        next.heights[index] = clampHeight(height + strength * falloff);
      } else if (brush === "lower") {
        next.heights[index] = clampHeight(height - strength * falloff);
      } else if (brush === "flatten") {
        const target = flattenTo ?? heightAt(terrain, x, z);
        next.heights[index] = clampHeight(height + (target - height) * falloff * Math.min(1, strength));
      } else {
        // Smooth averages this corner with its four neighbours, then eases toward that mean.
        let sum = height;
        let count = 1;
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = ix + dx;
          const nz = iz + dz;
          if (nx < 0 || nz < 0 || nx > TERRAIN_N || nz > TERRAIN_N) {
            continue;
          }
          sum += terrain.heights[nz * span + nx] ?? 0;
          count += 1;
        }
        next.heights[index] = clampHeight(height + (sum / count - height) * falloff);
      }
    }
  }
  return next;
}

/**
 * Raises a ring of hills around the edge of the yard.
 *
 * `terrain` defaults to a blank yard. Returns a new terrain with raise
 * dabs along each edge. Does not change `terrain`. The south and north
 * edges are raised first, then the west and east edges skip the corners
 * so those corners are not raised twice.
 */
export function mountainRing(terrain: Terrain = blankTerrain()): Terrain {
  let next = terrain;
  const span = TERRAIN_N * TERRAIN_STEP;
  const inset = 0;
  const radius = 8;
  const strength = 2.4;
  const step = 3;
  const min = TERRAIN_X0 + inset;
  const max = TERRAIN_X0 + span - inset;
  for (let x = min; x <= max; x += step) {
    next = applyBrush(next, "raise", x, min, radius, strength);
    next = applyBrush(next, "raise", x, max, radius, strength);
  }
  for (let z = min + step; z <= max - step; z += step) {
    next = applyBrush(next, "raise", min, z, radius, strength);
    next = applyBrush(next, "raise", max, z, radius, strength);
  }
  return next;
}
