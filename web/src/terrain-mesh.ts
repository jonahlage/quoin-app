import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
  ShaderMaterial,
  type Object3D,
} from "three";
import { TERRAIN_N, TERRAIN_STEP, TERRAIN_X0, TERRAIN_Z0, type Terrain } from "./terrain.ts";

const GRASS = new Color(0x3d5a32);
const DIRT = new Color(0x6b4a32);
const STONE = new Color(0x6e6a64);
const SNOW = new Color(0xd7e4ee);
const PATH = new Color(0x8a6840);
const WET = new Color(0x1c2a22);
const WATER_EDGE = new Color(0x06141c);
const WATER_BODY = new Color(0x14344a);
const WATER_GLINT = new Color(0xd7e6f6);

const WATER_VERTEX = `
attribute vec3 color;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  vColor = color;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WATER_FRAGMENT = `
uniform float uTime;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  float wave = sin(floor(vUv.x * 6.0) * 1.7 + uTime * 1.5) * sin(floor(vUv.y * 6.0) * 1.3 - uTime);
  float band = floor(wave * 2.0 + 2.0) / 4.0;
  vec3 color = mix(vColor, vec3(0.72, 0.84, 0.92), band * 0.35);
  gl_FragColor = vec4(color, 0.9);
}
`;

/**
 * True when that cell is inside the grid and painted water.
 */
function isWater(terrain: Terrain, ix: number, iz: number): boolean {
  if (ix < 0 || iz < 0 || ix >= TERRAIN_N || iz >= TERRAIN_N) {
    return false;
  }
  return terrain.paint[iz * TERRAIN_N + ix] === "water";
}

/**
 * Shore colour when the cell has a dry neighbour, open water with a glint when it does
 * not.
 */
function waterTone(terrain: Terrain, ix: number, iz: number): Color {
  let wet = 0;
  for (const [dx, dz] of [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    if (isWater(terrain, ix + dx, iz + dz)) {
      wet += 1;
    }
  }
  const shore = wet < 5;
  const tone = WATER_EDGE.clone().lerp(WATER_BODY, shore ? 0.45 : 0.85);
  if (!shore) {
    tone.lerp(WATER_GLINT, 0.22);
  }
  return tone;
}

/**
 * The colour for a paint kind. Water cells use the wet bank colour on the ground mesh.
 */
function groundColor(kind: string): Color {
  if (kind === "water") {
    return WET;
  }
  if (kind === "dirt") {
    return DIRT;
  }
  if (kind === "stone") {
    return STONE;
  }
  if (kind === "snow") {
    return SNOW;
  }
  if (kind === "path") {
    return PATH;
  }
  return GRASS;
}

/**
 * One flat-shaded mesh of the painted heightfield.
 */
function fillGround(terrain: Terrain): Mesh | null {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let iz = 0; iz < TERRAIN_N; iz += 1) {
    for (let ix = 0; ix < TERRAIN_N; ix += 1) {
      const kind = terrain.paint[iz * TERRAIN_N + ix] ?? "grass";
      const color = groundColor(kind);
      const base = positions.length / 3;
      for (const [vx, vz] of [
        [ix, iz],
        [ix + 1, iz],
        [ix + 1, iz + 1],
        [ix, iz + 1],
      ]) {
        const y = terrain.heights[vz * (TERRAIN_N + 1) + vx] ?? 0;
        positions.push(TERRAIN_X0 + vx * TERRAIN_STEP, y, TERRAIN_Z0 + vz * TERRAIN_STEP);
        colors.push(color.r, color.g, color.b);
      }
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }
  if (positions.length === 0) {
    return null;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new Mesh(
    geometry,
    new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide }),
  );
  mesh.name = "builder-ground";
  return mesh;
}

/**
 * A transparent sheet over every water cell, a little above the water line.
 */
function fillWater(terrain: Terrain): Mesh | null {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const level = terrain.waterLevel + 0.03;
  for (let iz = 0; iz < TERRAIN_N; iz += 1) {
    for (let ix = 0; ix < TERRAIN_N; ix += 1) {
      if (terrain.paint[iz * TERRAIN_N + ix] !== "water") {
        continue;
      }
      const color = waterTone(terrain, ix, iz);
      const base = positions.length / 3;
      for (const [vx, vz] of [
        [ix, iz],
        [ix + 1, iz],
        [ix + 1, iz + 1],
        [ix, iz + 1],
      ]) {
        positions.push(TERRAIN_X0 + vx * TERRAIN_STEP, level, TERRAIN_Z0 + vz * TERRAIN_STEP);
        colors.push(color.r, color.g, color.b);
        uvs.push(vx / TERRAIN_N, vz / TERRAIN_N);
      }
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }
  if (positions.length === 0) {
    return null;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const material = new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: DoubleSide,
  });
  material.userData.water = true;
  const mesh = new Mesh(geometry, material);
  mesh.name = "builder-water";
  return mesh;
}

/**
 * Ground and water grouped together. The water material is stored on the group for the
 * clock.
 */
export function makeTerrainMesh(terrain: Terrain): Group {
  const root = new Group();
  root.name = "builder-terrain";
  const ground = fillGround(terrain);
  const water = fillWater(terrain);
  if (ground) {
    root.add(ground);
  }
  if (water) {
    root.add(water);
    root.userData.waterMaterial = water.material;
  }
  return root;
}

/**
 * Advances the water shader's clock.
 */
export function tickWater(root: Object3D, time: number): void {
  const material = root.userData.waterMaterial as ShaderMaterial | undefined;
  if (material?.uniforms?.uTime) {
    material.uniforms.uTime.value = time;
  }
}
