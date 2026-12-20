import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  type Object3D,
} from "three";
import { heightAt, TERRAIN_N, TERRAIN_STEP, TERRAIN_X0, TERRAIN_Z0, type Terrain } from "./terrain.ts";

const WATER_SHALLOW = new Color(0x7eb8c4);
const WATER_DEEP = new Color(0x06141c);
const WATER_FOAM = new Color(0xf4f1ea);
const DEPTH_SPAN = 1.2;
const SHALLOW_ALPHA = 0.45;
const DEEP_ALPHA = 0.92;

const LEVEL_EPS = 0.0001;

const BED_GRASS = new Color(0x3d5a32);
const BED_DIRT = new Color(0x6b4a32);
const BED_STONE = new Color(0x6e6a64);
const BED_SNOW = new Color(0xd7e4ee);
const BED_PATH = new Color(0x8a6840);
const BED_WET = new Color(0x1c2a22);

const WATER_VERTEX = `
attribute vec3 color;
attribute vec3 bed;
attribute float foam;
attribute float alpha;
varying vec3 vColor;
varying vec3 vBed;
varying vec2 vUv;
varying float vFoam;
varying float vAlpha;
void main() {
  vColor = color;
  vBed = bed;
  vUv = uv;
  vFoam = foam;
  vAlpha = alpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WATER_FRAGMENT = `
uniform float uTime;
uniform vec3 uFoam;
varying vec3 vColor;
varying vec3 vBed;
varying vec2 vUv;
varying float vFoam;
varying float vAlpha;
void main() {
  float wave = sin(floor(vUv.x * 6.0) * 1.7 + uTime * 1.5) * sin(floor(vUv.y * 6.0) * 1.3 - uTime);
  float band = floor(wave * 2.0 + 2.0) / 4.0;
  vec3 color = mix(vColor, vec3(0.72, 0.84, 0.92), band * 0.35);
  color = mix(color, vBed, 0.4);
  float px = floor(fract(vUv.x * 64.0) * 4.0);
  float py = floor(fract(vUv.y * 64.0) * 4.0);
  float drift = floor(uTime * 2.0);
  float n = fract(sin(px * 12.9898 + py * 78.233 + drift * 4.7) * 43758.5453);
  float speck = step(0.42, n);
  float along = step(0.5, vFoam);
  color = mix(color, uFoam, along * speck);
  gl_FragColor = vec4(color, vAlpha);
}
`;

type Corner = { x: number; z: number; h: number };
type SurfacePoint = { x: number; y: number; z: number };

/**
 * Height and world position of one grid corner.
 *
 * `terrain` is the yard. `ix` and `iz` are the corner indices. Returns the
 * world x and z and the stored height, or 0 when that sample is missing.
 * Does not change the terrain.
 */
function cornerAt(terrain: Terrain, ix: number, iz: number): Corner {
  const h = terrain.heights[iz * (TERRAIN_N + 1) + ix] ?? 0;
  return {
    x: TERRAIN_X0 + ix * TERRAIN_STEP,
    z: TERRAIN_Z0 + iz * TERRAIN_STEP,
    h,
  };
}

/**
 * True when every corner of the cell sits above the water line.
 *
 * `terrain` is the yard. `ix` and `iz` are the cell indices. `level` is the
 * water line. Returns true when all four corners are above the line by more
 * than LEVEL_EPS. Does not change the terrain. A painted water cell that
 * sits entirely above the line is not covered.
 */
function cellAbove(terrain: Terrain, ix: number, iz: number, level: number): boolean {
  return [
    cornerAt(terrain, ix, iz),
    cornerAt(terrain, ix + 1, iz),
    cornerAt(terrain, ix + 1, iz + 1),
    cornerAt(terrain, ix, iz + 1),
  ].every((corner) => corner.h > level + LEVEL_EPS);
}

/**
 * True when any corner of the cell dips below the water line.
 *
 * `terrain` is the yard. `ix` and `iz` are the cell indices. `level` is the
 * water line. Returns true when at least one corner is below the line by
 * more than LEVEL_EPS. Does not change the terrain. A cell that only sits
 * on the line does not spread.
 */
function cellDeep(terrain: Terrain, ix: number, iz: number, level: number): boolean {
  return [
    cornerAt(terrain, ix, iz),
    cornerAt(terrain, ix + 1, iz),
    cornerAt(terrain, ix + 1, iz + 1),
    cornerAt(terrain, ix, iz + 1),
  ].some((corner) => corner.h < level - LEVEL_EPS);
}

/**
 * The point where an edge crosses the water line. It lies on the edge and on
 * the water.
 *
 * `a` and `b` are the two corners. `level` is the water line. Returns the
 * crossing, with y on the water line. When the two heights are almost the
 * same, t stays 0 so a flat edge does not divide by zero. t is held on the
 * edge. Does not change the corners.
 */
function crossPoint(a: Corner, b: Corner, level: number): SurfacePoint {
  const span = b.h - a.h;
  const t = Math.abs(span) < 1e-8 ? 0 : (level - a.h) / span;
  const clamped = Math.max(0, Math.min(1, t));
  return {
    x: a.x + (b.x - a.x) * clamped,
    y: level,
    z: a.z + (b.z - a.z) * clamped,
  };
}

/**
 * True when two surface points are the same place on the grid.
 *
 * `a` and `b` are the points. Returns true when their x and z differ by
 * less than a hundred-thousandth. Height is ignored, because every water
 * point already sits on the line. Does not change the points.
 */
function samePoint(a: SurfacePoint, b: SurfacePoint): boolean {
  return Math.abs(a.x - b.x) < 1e-5 && Math.abs(a.z - b.z) < 1e-5;
}

/**
 * Adds a corner of the water surface, skipping a repeat of the previous one.
 *
 * `points` is the polygon so far. `point` is the next corner. Returns
 * nothing. Pushes the point unless it matches the last one, so a crossing
 * that lands on a corner does not add a zero-length edge. Changes `points`.
 */
function pushPoint(points: SurfacePoint[], point: SurfacePoint): void {
  const last = points[points.length - 1];
  if (last && samePoint(last, point)) {
    return;
  }
  points.push(point);
}

/**
 * The part of one cell that is at or under the water line, laid flat on that
 * line.
 *
 * `terrain` is the yard. `ix` and `iz` are the cell indices. `level` is the
 * water line. Returns the wet polygon, or an empty list when fewer than
 * three points remain. Does not change the terrain. Walks the four edges
 * and keeps a wet corner, or the crossing when the edge leaves or enters
 * the water.
 */
function clipCell(terrain: Terrain, ix: number, iz: number, level: number): SurfacePoint[] {
  const corners = [
    cornerAt(terrain, ix, iz),
    cornerAt(terrain, ix + 1, iz),
    cornerAt(terrain, ix + 1, iz + 1),
    cornerAt(terrain, ix, iz + 1),
  ];
  const points: SurfacePoint[] = [];
  for (let index = 0; index < corners.length; index += 1) {
    const a = corners[index];
    const b = corners[(index + 1) % corners.length];
    const aWet = a.h <= level + LEVEL_EPS;
    const bWet = b.h <= level + LEVEL_EPS;
    if (aWet && bWet) {
      pushPoint(points, { x: b.x, y: level, z: b.z });
    } else if (aWet && !bWet) {
      // Leaving the water: keep the crossing, not the dry corner.
      pushPoint(points, crossPoint(a, b, level));
    } else if (!aWet && bWet) {
      // Entering the water: the crossing, then the wet corner.
      pushPoint(points, crossPoint(a, b, level));
      pushPoint(points, { x: b.x, y: level, z: b.z });
    }
  }
  if (points.length > 1 && samePoint(points[0], points[points.length - 1])) {
    points.pop();
  }
  return points.length >= 3 ? points : [];
}

/**
 * How far this point sits under the water line. Ground on or above the line
 * is 0.
 *
 * `terrain` is the yard. `x` and `z` are world metres. `level` is the water
 * line. Returns the depth, never negative. Does not change the terrain.
 */
function waterDepth(terrain: Terrain, x: number, z: number, level: number): number {
  return Math.max(0, level - heightAt(terrain, x, z));
}

/**
 * 0 in the shallows and 1 once the bed is a span under the line, in four steps.
 *
 * `depth` is how far the bed sits under the line. Returns a band from 0 to
 * 1 in steps of a third. Does not change the terrain. The steps keep the
 * water from fading smoothly, so the pixel look stays.
 */
function depthBand(depth: number): number {
  const t = Math.min(1, Math.max(0, depth) / DEPTH_SPAN);
  return Math.min(1, Math.floor(t * 4) / 3);
}

/**
 * Light colour in the shallows, darker as the band goes deeper.
 *
 * `depth` is how far the bed sits under the line. Returns a new colour
 * between the shallow and deep water tints. Does not change those tints.
 */
function depthColor(depth: number): Color {
  return WATER_SHALLOW.clone().lerp(WATER_DEEP, depthBand(depth));
}

/**
 * Thin in the shallows so the bed shows through, and heavier in deep water.
 *
 * `depth` is how far the bed sits under the line. Returns an alpha from
 * SHALLOW_ALPHA to DEEP_ALPHA along the same band as the colour. Does not
 * change the mesh.
 */
function depthAlpha(depth: number): number {
  const band = depthBand(depth);
  return SHALLOW_ALPHA + (DEEP_ALPHA - SHALLOW_ALPHA) * band;
}

/**
 * The paint under a world point, using the same colours as the ground mesh.
 *
 * `kind` is the cell paint. Returns the matching bed colour, or grass when
 * the kind is unknown. Does not change the terrain.
 */
function bedColor(kind: string): Color {
  if (kind === "water") {
    return BED_WET;
  }
  if (kind === "dirt") {
    return BED_DIRT;
  }
  if (kind === "stone") {
    return BED_STONE;
  }
  if (kind === "snow") {
    return BED_SNOW;
  }
  if (kind === "path") {
    return BED_PATH;
  }
  return BED_GRASS;
}

/**
 * The bed seen through the water: one step east of the point, not straight down.
 *
 * `terrain` is the yard. `x` and `z` are world metres. Returns the paint of
 * the cell one step to the east, or grass when that cell is off the grid.
 * Does not change the terrain. The offset is the cheap refraction: the bed
 * sits a little aside from the point above it.
 */
function refractedBed(terrain: Terrain, x: number, z: number): Color {
  const ix = Math.floor((x + TERRAIN_STEP - TERRAIN_X0) / TERRAIN_STEP);
  const iz = Math.floor((z - TERRAIN_Z0) / TERRAIN_STEP);
  if (ix < 0 || iz < 0 || ix >= TERRAIN_N || iz >= TERRAIN_N) {
    return BED_GRASS;
  }
  return bedColor(terrain.paint[iz * TERRAIN_N + ix] ?? "grass");
}

/**
 * 1 when this covered cell shares a side with land, otherwise 0.
 *
 * `covered` is the flood-fill mask. `ix` and `iz` are the cell indices.
 * Returns 1 on a shore cell and 0 inland, off the grid, or when the cell
 * is not covered. Does not change the mask. A neighbour off the grid
 * counts as land, so the yard rim foams.
 */
function shoreFoam(covered: Uint8Array, ix: number, iz: number): number {
  if (ix < 0 || iz < 0 || ix >= TERRAIN_N || iz >= TERRAIN_N || covered[iz * TERRAIN_N + ix] !== 1) {
    return 0;
  }
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const nx = ix + dx;
    const nz = iz + dz;
    if (nx < 0 || nz < 0 || nx >= TERRAIN_N || nz >= TERRAIN_N || covered[nz * TERRAIN_N + nx] !== 1) {
      return 1;
    }
  }
  return 0;
}

/**
 * Painted water, plus every dipped cell that touches it. Cells that only sit on
 * the line do not spread, so a flat yard does not turn into a lake.
 *
 * `terrain` is the yard. `level` is the water line. Returns a mask with 1
 * on each covered cell. Does not change the terrain. Starts from painted
 * water that is not entirely above the line, then walks to neighbouring
 * cells that dip below it.
 */
function cellsToCover(terrain: Terrain, level: number): Uint8Array {
  const covered = new Uint8Array(TERRAIN_N * TERRAIN_N);
  const queue: number[] = [];
  for (let iz = 0; iz < TERRAIN_N; iz += 1) {
    for (let ix = 0; ix < TERRAIN_N; ix += 1) {
      const id = iz * TERRAIN_N + ix;
      if (terrain.paint[id] !== "water" || cellAbove(terrain, ix, iz, level)) {
        continue;
      }
      covered[id] = 1;
      queue.push(id);
    }
  }
  for (let head = 0; head < queue.length; head += 1) {
    const id = queue[head];
    const ix = id % TERRAIN_N;
    const iz = Math.floor(id / TERRAIN_N);
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = ix + dx;
      const nz = iz + dz;
      if (nx < 0 || nz < 0 || nx >= TERRAIN_N || nz >= TERRAIN_N) {
        continue;
      }
      const next = nz * TERRAIN_N + nx;
      if (covered[next] === 1 || !cellDeep(terrain, nx, nz, level)) {
        continue;
      }
      covered[next] = 1;
      queue.push(next);
    }
  }
  return covered;
}

/**
 * A water surface that meets the terrain on the water line. Each point takes its
 * colour and thickness from how deep the bed is, and shows the bed from a step to
 * the side. The clock can lift it a few steps. Sculpting the bank moves this edge.
 *
 * `terrain` is the yard. Returns the water mesh, or null when no cell is
 * covered. Does not add the mesh to a scene. Stores the resting heights on
 * the geometry so tickWater can lift from the line. Depth is not written,
 * so the ground still shows through.
 */
export function makeWaterMesh(terrain: Terrain): Mesh | null {
  const level = terrain.waterLevel;
  const covered = cellsToCover(terrain, level);
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const foams: number[] = [];
  const depths: number[] = [];
  const alphas: number[] = [];
  const beds: number[] = [];
  const restY: number[] = [];
  const indices: number[] = [];
  const span = TERRAIN_N * TERRAIN_STEP;
  for (let iz = 0; iz < TERRAIN_N; iz += 1) {
    for (let ix = 0; ix < TERRAIN_N; ix += 1) {
      if (covered[iz * TERRAIN_N + ix] !== 1) {
        continue;
      }
      const polygon = clipCell(terrain, ix, iz, level);
      if (polygon.length < 3) {
        continue;
      }
      const foam = shoreFoam(covered, ix, iz);
      const base = positions.length / 3;
      for (const point of polygon) {
        const depth = waterDepth(terrain, point.x, point.z, level);
        const color = depthColor(depth);
        const bed = refractedBed(terrain, point.x, point.z);
        positions.push(point.x, point.y, point.z);
        colors.push(color.r, color.g, color.b);
        uvs.push((point.x - TERRAIN_X0) / span, (point.z - TERRAIN_Z0) / span);
        foams.push(foam);
        depths.push(depth);
        alphas.push(depthAlpha(depth));
        beds.push(bed.r, bed.g, bed.b);
        restY.push(point.y);
      }
      // Fan from the first vertex. The clip can leave 3 to 8 corners.
      for (let index = 1; index < polygon.length - 1; index += 1) {
        indices.push(base, base + index, base + index + 1);
      }
    }
  }
  if (positions.length === 0) {
    return null;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("foam", new Float32BufferAttribute(foams, 1));
  geometry.setAttribute("depth", new Float32BufferAttribute(depths, 1));
  geometry.setAttribute("alpha", new Float32BufferAttribute(alphas, 1));
  geometry.setAttribute("bed", new Float32BufferAttribute(beds, 3));
  geometry.setIndex(indices);
  geometry.userData.restY = new Float32Array(restY);
  const material = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFoam: { value: WATER_FOAM } },
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  material.userData.water = true;
  const mesh = new Mesh(geometry, material);
  mesh.name = "builder-water";
  return mesh;
}

const WAVE_STEP = 0.01;

/**
 * A few pixel steps above the resting water line. One column of water moves
 * together.
 *
 * `x` and `z` are world metres. `time` is the clock in seconds. Returns a
 * lift of 0 to 3 hundredths. Does not change the mesh. Flooring x and z
 * keeps a whole metre column on the same step, matching the pixel look.
 */
function waveLift(x: number, z: number, time: number): number {
  const sway = Math.sin(Math.floor(x) * 1.7 + time * 1.5) * Math.sin(Math.floor(z) * 1.3 - time);
  const band = Math.floor(sway * 2 + 2);
  return Math.max(0, Math.min(3, band)) * WAVE_STEP;
}

/**
 * Advances the water clock and lifts the surface a few steps above the line.
 *
 * `root` is the terrain group, or the water mesh's parent. `time` is the
 * clock in seconds. Returns nothing. Updates the shader clock when the
 * group stored the water material, then lifts each water vertex from its
 * resting height. Does nothing when the water mesh or its rest heights
 * are missing.
 */
export function tickWater(root: Object3D, time: number): void {
  const material = root.userData.waterMaterial as ShaderMaterial | undefined;
  if (material?.uniforms?.uTime) {
    material.uniforms.uTime.value = time;
  }
  let water: Mesh | undefined;
  root.traverse((node) => {
    if (node.name === "builder-water") {
      water = node as Mesh;
    }
  });
  const positions = water?.geometry.getAttribute("position");
  const rest = water?.geometry.userData.restY as Float32Array | undefined;
  if (!positions || !rest) {
    return;
  }
  for (let index = 0; index < positions.count; index += 1) {
    positions.setY(index, rest[index] + waveLift(positions.getX(index), positions.getZ(index), time));
  }
  positions.needsUpdate = true;
}
