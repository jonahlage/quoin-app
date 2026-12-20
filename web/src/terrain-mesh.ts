import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
} from "three";
import { TERRAIN_N, TERRAIN_STEP, TERRAIN_X0, TERRAIN_Z0, type Terrain } from "./terrain.ts";
import { makeWaterMesh, tickWater } from "./water-mesh.ts";

export { tickWater };

const GRASS = new Color(0x3d5a32);
const DIRT = new Color(0x6b4a32);
const STONE = new Color(0x6e6a64);
const SNOW = new Color(0xd7e4ee);
const PATH = new Color(0x8a6840);
const WET = new Color(0x1c2a22);

/**
 * The colour for a paint kind. Water cells use the wet bank colour on the ground mesh.
 *
 * `kind` is the cell paint. Returns the matching colour, or grass when the
 * kind is unknown. Does not change the terrain. Water itself is a separate
 * mesh, so the ground under it stays the dark bank.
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
 *
 * `terrain` is the yard. Returns the ground mesh, or null when no cell
 * produced vertices. Does not add the mesh to a scene. Each cell is its
 * own four vertices so neighbouring paints do not blend, and the two
 * triangles share the cell colour.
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
      // Corners run south-west, south-east, north-east, north-west so the
      // two triangles cover the cell without a shared vertex from the next cell.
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
 * Ground and water grouped together. The water material is stored on the group
 * for the clock.
 *
 * `terrain` is the yard. Returns a group named builder-terrain. Adds the
 * ground mesh when one was built, and the water mesh when any cell is
 * covered. Stores the water material on the group so tickWater can advance
 * the clock. Does not add the group to a scene.
 */
export function makeTerrainMesh(terrain: Terrain): Group {
  const root = new Group();
  root.name = "builder-terrain";
  const ground = fillGround(terrain);
  const water = makeWaterMesh(terrain);
  if (ground) {
    root.add(ground);
  }
  if (water) {
    root.add(water);
    root.userData.waterMaterial = water.material;
  }
  return root;
}
