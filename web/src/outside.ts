// Moonlit valley outside the glass doors. Distances are metres, east is +x.
// Hills, water and trees are painted (unlit vertex colour plus a soft texture) so the
// night reads as a picture: dark and detailed near the porch, pale blue at the horizon.
// Mesh counts stay modest: one terrain, two water ribbons, a handful of instanced pines.

import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ClampToEdgeWrapping,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  Object3D,
  PointLight,
  Points,
  PointsMaterial,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Scene,
  type Texture,
} from "three";
import {
  FRONT_DOOR_X,
  PORCH_CENTER,
  ridgeScale,
  PORCH_INNER_X,
  PORCH_OUTER_X,
  PORCH_RADIUS,
  PORCH_Z1,
  PORCH_WRAP_Z,
  ROOM,
  WINDOW_Z,
  FRONT_POST_DEPTH,
  FRONT_POST_Z,
  FRONT_STONE_DEPTH,
  FRONT_STONE_Z,
  porchSupportZs,
} from "./hall-frame";
import wallStoneUrl from "../art/hall/stone-wall/stone-wall-rubble-b23a-tile.png";

export { PORCH_CENTER, PORCH_RADIUS };
// High along the valley, so the disc sits in the upper third of the porch view.
// High over the front gable so the start-screen moon sits just right of the peak.
export const MOON_AT = { x: 2.4, y: 13.2, z: -6 };

/**
 * A porch or gate lantern: its light, the flame mesh, and the phase the flicker uses.
 */
export type LanternGlow = {
  light: PointLight;
  flame: Mesh;
  base: number;
  phase: number;
  restY: number;
};

/**
 * What buildOutside hands back for the hall to animate: water, lanterns, smoke, and pine
 * crowns.
 */
export type OutsideExtras = {
  waterMaps: Texture[];
  river: Mesh;
  lanternAt: { x: number; y: number; z: number };
  frontLanterns: LanternGlow[];
  sconceLights: PointLight[];
  smoke: Mesh[];
  pines: Group[];
};

const HORIZON = new Color(0x8eafd4);

/**
 * A nearest-filtered canvas texture for pixel art that tiles.
 *
 * `width` and `height` are the canvas size in pixels. `paint` draws the tile
 * with smoothing off. Returns the texture, nearest-filtered, repeating, and
 * in sRGB. Throws if the canvas has no 2d context. Creates a canvas.
 */
function pixelTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Missing canvas.");
  }
  ctx.imageSmoothingEnabled = false;
  paint(ctx, width, height);
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A deterministic value in 0..1 from a number. The same input always returns the same
 * output.
 *
 * `n` is the seed. Returns a value in 0..1. Does not keep state.
 */
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Z of the lake and river centre at an easting.
 *
 * `x` is the easting. Returns the centre z of the water. Does not place a mesh.
 */
function riverCenter(x: number): number {
  const t = x - (ROOM.east + 4);
  return WINDOW_Z - t * 0.11 + Math.sin(t * 0.037) * 9 + Math.sin(t * 0.013 + 0.6) * 3.6 + Math.sin(t * 0.09) * 1.6;
}

/**
 * Water surface height. It sits just above the porch and falls slightly as x goes east.
 *
 * `x` is the easting. Returns the water Y. Does not place a mesh.
 */
function waterY(x: number): number {
  const t = Math.max(0, x - (PORCH_CENTER.x + PORCH_RADIUS));
  return 0.02 - t * 0.0035;
}

/**
 * Half the water width. A wide lake just off the porch, narrowing into the river that
 * feeds it.
 *
 * `x` is the easting. Returns half the water width. Does not place a mesh.
 */
function riverHalf(x: number): number {
  const t = Math.max(0, x - (PORCH_CENTER.x + PORCH_RADIUS));
  // Wide lake just off the porch. Farther out it narrows into the river that feeds it.
  const lake = 16 * Math.exp(-((t - 22) * (t - 22)) / 900);
  const feed = 1.35 + 0.9 * Math.exp(-t / 120);
  return Math.max(lake, feed);
}

/**
 * A smooth bump, 1 at the centre and falling off with distance.
 *
 * `x` is the sample. `center` is the peak. `width` is how far the bump
 * spreads. Returns a value from 0 to 1. Does not place a mesh.
 */
function bell(x: number, center: number, width: number): number {
  const u = (x - center) / width;
  return Math.exp(-u * u);
}

/**
 * 0 over the water, rising to 1 once a point is off the banks.
 *
 * `x` and `z` are the floor point. Returns 0 on the water and 1 once the
 * point is 12 metres off the bank. Does not place a mesh.
 */
function sideOpen(x: number, z: number): number {
  const d = Math.abs(z - riverCenter(x));
  return Math.min(1, Math.max(0, (d - riverHalf(x)) / 12));
}

/**
 * Ground height. Flat inside the porch clearance, then hills on the banks and a low ridge
 * far east.
 *
 * `x` and `z` are the floor point. Returns the ground Y. Inside the porch
 * clearance the ground stays at 0 so the deck sits on a flat pad. Does not
 * place a mesh.
 */
function heightAt(x: number, z: number): number {
  const fromPorch = Math.hypot(x - PORCH_CENTER.x, z - PORCH_CENTER.z);
  const clear = fromPorch < PORCH_RADIUS + 0.8 ? 0 : Math.min(1, (fromPorch - PORCH_RADIUS - 0.8) / 9);
  const east = Math.max(0, x - PORCH_CENTER.x);
  const swell =
    Math.sin(x * 0.021 + 0.4) * 1.15 +
    Math.sin(z * 0.017 + x * 0.007) * 0.85 +
    Math.sin(x * 0.046 + z * 0.02) * 0.45;
  const ranges =
    bell(x, PORCH_CENTER.x + 26, 16) * 2.4 +
    bell(x, PORCH_CENTER.x + 58, 24) * 3.6 +
    bell(x, PORCH_CENTER.x + 102, 30) * 4.4 +
    bell(x, PORCH_CENTER.x + 155, 38) * 3.2;
  const farRidge = bell(x, PORCH_CENTER.x + 188, 46) * 1.35;
  const side = sideOpen(x, z);
  const banks = (swell + ranges) * side + farRidge * (0.4 + 0.6 * side);
  const fade = Math.min(1, east / 10);
  return clear * (waterY(x) - 0.05 + banks * fade);
}

/**
 * Scales a box's UVs so a tile keeps one size in metres on every face.
 *
 * `geometry` is the box. `w`, `h`, and `d` are its size in metres. `tileW`
 * and `tileH` are the tile size, defaulting to 0.36. Returns nothing. Writes
 * the UVs on `geometry`.
 */
function worldUvs(geometry: BoxGeometry, w: number, h: number, d: number, tileW = 0.36, tileH = tileW): void {
  const uv = geometry.getAttribute("uv");
  const spans: Array<[number, number]> = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let face = 0; face < 6; face += 1) {
    const span = spans[face];
    if (!span) {
      continue;
    }
    const [spanU, spanV] = span;
    for (let i = face * 4; i < face * 4 + 4; i += 1) {
      uv.setXY(i, (uv.getX(i) * spanU) / tileW, (uv.getY(i) * spanV) / tileH);
    }
  }
  uv.needsUpdate = true;
}

/**
 * A box mesh. When the material has a map, the UVs are scaled to the box.
 *
 * `w`, `h`, and `d` are the box size. `material` is the surface. `tileW` and
 * `tileH` are the tile size. Returns the mesh. Does not add it to the scene.
 */
function timberBox(
  w: number,
  h: number,
  d: number,
  material: MeshLambertMaterial,
  tileW = 0.36,
  tileH = tileW,
): Mesh {
  const geometry = new BoxGeometry(w, h, d);
  if (material.map) {
    worldUvs(geometry, w, h, d, tileW, tileH);
  }
  return new Mesh(geometry, material);
}

/**
 * A canvas texture with mipmaps and linear filtering, for planks and bark seen up close.
 *
 * `width` and `height` are the canvas size in pixels. `paint` draws the
 * tile. Returns the texture, linearly filtered, repeating, and in sRGB.
 * Throws if the canvas has no 2d context. Creates a canvas.
 */
function fineTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Missing canvas.");
  }
  paint(ctx, width, height);
  const texture = new CanvasTexture(canvas);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A repeating plank material. tint multiplies the boards.
 *
 * `tint` multiplies the boards, and defaults to a warm white. Returns the
 * material. Paints a canvas.
 */
function plankMaterial(tint = 0xfff0e2): MeshLambertMaterial {
  const plankTex = fineTexture(256, 256, (ctx, w, h) => {
    const boards = ["#8d6242", "#9a6c48", "#7d5838", "#a4744e", "#85603c"];
    const bh = 32;
    for (let y = 0; y < h; y += bh) {
      const board = y / bh;
      ctx.fillStyle = boards[board % boards.length] ?? "#8d6242";
      ctx.fillRect(0, y, w, bh);
      for (let row = 2; row < bh - 2; row += 3) {
        const shade = 90 + ((board * 5 + row) % 7) * 8;
        ctx.fillStyle = `rgba(62, 36, 18, ${0.08 + (row % 2) * 0.05})`;
        ctx.fillRect(0, y + row, w, 1);
        ctx.fillStyle = `rgba(${shade + 40}, ${shade}, ${shade - 20}, 0.12)`;
        ctx.fillRect((row * 17) % w, y + row, 18, 1);
      }
      ctx.fillStyle = "rgba(36, 20, 12, 0.55)";
      ctx.fillRect(0, y, w, 2);
      ctx.fillStyle = "rgba(255, 226, 186, 0.18)";
      ctx.fillRect(0, y + 2, w, 1);
    }
  });
  return new MeshLambertMaterial({ map: plankTex, color: tint });
}

/**
 * A bark material for posts and rails. tint multiplies the log.
 *
 * `tint` multiplies the log, and defaults to a warm white. Returns the
 * material. Paints a canvas.
 */
function logMaterial(tint = 0xfff0e2): MeshLambertMaterial {
  const bark = fineTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#7a5438";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      const wave = Math.sin(y * 0.18) * 6;
      for (let band = 0; band < 18; band += 1) {
        const x = Math.floor((band * w) / 18 + wave);
        const tone = 70 + ((band * 3 + y) % 5) * 12;
        ctx.fillStyle = `rgba(${tone + 28}, ${tone}, ${tone - 24}, 0.35)`;
        ctx.fillRect(x, y, 2, 1);
      }
    }
    ctx.fillStyle = "rgba(48, 28, 16, 0.45)";
    ctx.beginPath();
    ctx.ellipse(150, 70, 10, 7, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(196, 154, 110, 0.35)";
    ctx.beginPath();
    ctx.ellipse(152, 68, 4, 3, 0.4, 0, Math.PI * 2);
    ctx.fill();
  });
  return new MeshLambertMaterial({ map: bark, color: tint });
}

// One roof plane. The east slope keeps the same pitch past the wall and over the side porch.
const ROOF_PEAK_Y = 5.7;
const ROOF_PITCH = 0.45;
const ROOF_HOUSE_HALF = 4.05;
const ROOF_THICK = 0.18;
const HOUSE_WOOD = 0x7a5840;
const PORCH_WOOD = 0xfff6ea;

/**
 * Roof height at x, from the ridge peak and the constant pitch.
 *
 * `x` is the easting from the ridge. Returns the roof Y. Does not place a mesh.
 */
function roofY(x: number): number {
  return ROOF_PEAK_Y - ROOF_PITCH * Math.abs(x);
}

/**
 * Adds one roof slab between two x positions, pitched to follow the roof.
 *
 * `scene` receives the slab. `x0` and `x1` are the ends. `z` is the centre
 * depth. `depth` is the slab's z size. `material` is the surface. `thick` is
 * the slab thickness. Returns the slab. Adds it to `scene`.
 */
function addSlope(
  scene: Scene,
  x0: number,
  x1: number,
  z: number,
  depth: number,
  material: MeshLambertMaterial,
  thick = ROOF_THICK,
): Mesh {
  const y0 = roofY(x0);
  const y1 = roofY(x1);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const slab = timberBox(Math.hypot(dx, dy), thick, depth, material, 0.34);
  slab.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
  slab.rotation.z = Math.atan2(dy, dx);
  scene.add(slab);
  return slab;
}

/**
 * A round timber rail along x or z.
 *
 * `scene` receives the rail. `x`, `y`, and `z` are its centre. `length` is
 * its length. `axis` is the run. `material` is the bark. Returns nothing.
 * Adds the rail to `scene`.
 */
function roundRail(
  scene: Scene,
  x: number,
  y: number,
  z: number,
  length: number,
  axis: "x" | "z",
  material: MeshLambertMaterial,
): void {
  const rail = new Mesh(new CylinderGeometry(0.09, 0.09, length, 10), material);
  rail.position.set(x, y, z);
  if (axis === "z") {
    rail.rotation.x = Math.PI / 2;
  } else {
    rail.rotation.z = Math.PI / 2;
  }
  scene.add(rail);
}

/**
 * The east deck, its posts and rails, and the porch lantern. Returns where that lantern
 * hangs.
 *
 * `scene` receives the porch. Returns the lantern hang point. Adds the deck,
 * posts, rails, and a cool fill light to `scene`.
 */
function buildPorch(scene: Scene): { x: number; y: number; z: number } {
  // The east deck turns the back corner. The house roof already covers that turn.
  const plank = plankMaterial(PORCH_WOOD);
  const edge = plankMaterial(PORCH_WOOD);
  const log = logMaterial(PORCH_WOOD);
  const deckW = PORCH_OUTER_X - PORCH_INNER_X;
  const deckD = PORCH_Z1 - PORCH_WRAP_Z;
  const deck = new Mesh(new BoxGeometry(deckW, 0.16, deckD), plank);
  deck.position.set(PORCH_INNER_X + deckW / 2, -0.08, (PORCH_WRAP_Z + PORCH_Z1) / 2);
  scene.add(deck);
  const returnX = ROOM.east - 2.2;
  const returnFar = ROOM.back - 0.28;
  const returnW = PORCH_INNER_X - returnX;
  const returnD = returnFar - PORCH_WRAP_Z;
  const turn = new Mesh(new BoxGeometry(returnW, 0.16, returnD), plank);
  turn.position.set(returnX + returnW / 2, -0.08, PORCH_WRAP_Z + returnD / 2);
  scene.add(turn);
  const fascia = new Mesh(new BoxGeometry(0.16, 0.22, deckD + 0.08), edge);
  fascia.position.set(PORCH_OUTER_X - 0.02, -0.11, (PORCH_WRAP_Z + PORCH_Z1) / 2);
  scene.add(fascia);
  const backFascia = new Mesh(new BoxGeometry(PORCH_OUTER_X - returnX, 0.22, 0.16), edge);
  backFascia.position.set((returnX + PORCH_OUTER_X) / 2, -0.11, PORCH_WRAP_Z + 0.02);
  scene.add(backFascia);

  const postX = PORCH_OUTER_X - 0.22;
  const [zNear, zMid, zFar] = porchSupportZs(PORCH_WRAP_Z + 0.28, PORCH_Z1 - 0.28);
  const beamY = roofY(postX) - 0.12;
  const header = new Mesh(new BoxGeometry(0.28, 0.2, zFar - zNear + 0.36), log);
  header.position.set(postX, beamY, (zNear + zFar) / 2);
  scene.add(header);
  const turnPostX = returnX + 0.22;
  const turnPostH = roofY(turnPostX) - 0.06;
  const turnPost = new Mesh(new CylinderGeometry(0.16, 0.22, turnPostH, 8), log);
  turnPost.position.set(turnPostX, turnPostH / 2, PORCH_WRAP_Z + 0.28);
  scene.add(turnPost);
  addSlope(scene, turnPostX, postX, PORCH_WRAP_Z + 0.22, 0.28, log, 0.16);

  const posts: Array<{ x: number; z: number }> = [];
  for (const z of [zNear, zMid, zFar]) {
    const postH = beamY + 0.06;
    const post = new Mesh(new CylinderGeometry(0.16, 0.22, postH, 8), log);
    post.position.set(postX, postH / 2, z);
    scene.add(post);
    posts.push({ x: postX, z });
  }
  for (let i = 0; i < posts.length - 1; i += 1) {
    const a = posts[i];
    const b = posts[i + 1];
    if (!a || !b) {
      continue;
    }
    const len = Math.abs(b.z - a.z);
    for (const y of [0.48, 0.98]) {
      roundRail(scene, a.x, y, (a.z + b.z) / 2, len, "z", log);
    }
  }
  for (const y of [0.48, 0.98]) {
    roundRail(scene, (turnPostX + postX) / 2, y, PORCH_WRAP_Z + 0.22, postX - turnPostX, "x", log);
  }
  for (const post of posts) {
    const cap = new Mesh(new CylinderGeometry(0.2, 0.18, 0.06, 8), log);
    cap.position.set(post.x, beamY + 0.12, post.z);
    scene.add(cap);
  }
  const turnCap = new Mesh(new CylinderGeometry(0.2, 0.18, 0.06, 8), log);
  turnCap.position.set(turnPostX, turnPostH + 0.02, PORCH_WRAP_Z + 0.28);
  scene.add(turnCap);

  const moonFill = new PointLight(0xb7c6e4, 1.4, 3.2, 1.6);
  moonFill.position.set(PORCH_CENTER.x + 0.2, 2.35, PORCH_CENTER.z);
  scene.add(moonFill);
  return { x: postX - 0.45, y: 1.65, z: zMid };
}

/**
 * The valley mesh east of the hall, coloured from the porch out to the horizon, then the
 * pines on it.
 *
 * `scene` receives the terrain and the pines. Returns nothing. Adds the
 * meadow mesh and the instanced trees to `scene`.
 */
function buildTerrain(scene: Scene): void {
  // Outside the east wall's outer face, so the meadow cannot show on the hall floor.
  const x0 = ROOM.east + 0.3;
  const x1 = ROOM.east + 210;
  const z0 = -230;
  const z1 = 240;
  const nx = 150;
  const nz = 120;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const color = new Color();
  const near = new Color(0x1c3336);
  const mid = new Color(0x2c4550);
  const far = new Color(0x7a96b4);
  const crest = new Color(0x9aa8b4);
  const bank = new Color(0x1a282c);
  const valley = new Color(0x121c22);
  const moonDir = new Vector3(MOON_AT.x, MOON_AT.y, MOON_AT.z);
  for (let iz = 0; iz <= nz; iz += 1) {
    for (let ix = 0; ix <= nx; ix += 1) {
      const x = x0 + ((x1 - x0) * ix) / nx;
      const z = z0 + ((z1 - z0) * iz) / nz;
      const y = heightAt(x, z);
      positions.push(x, y, z);
      uvs.push(x / 3.2, z / 3.2);
      const dist = Math.max(0, x - PORCH_CENTER.x);
      const haze = Math.min(1, dist / 165);
      color.copy(near).lerp(mid, Math.min(1, haze * 1.5)).lerp(far, haze * haze);
      const dx = 1.4;
      const slopeX = heightAt(x + dx, z) - heightAt(x - dx, z);
      const slopeZ = heightAt(x, z + dx) - heightAt(x, z - dx);
      const normal = new Vector3(-slopeX, dx * 2, -slopeZ).normalize();
      const toMoon = moonDir.clone().sub(new Vector3(x, y, z)).normalize();
      const lit = Math.max(0, normal.dot(toMoon));
      if (lit > 0.5 && normal.y > 0.62) {
        color.lerp(crest, (lit - 0.5) * 0.55);
      }
      if (y < 0.35) {
        color.lerp(valley, Math.min(0.55, (0.35 - y) * 0.8));
      }
      const wet = Math.exp(-((z - riverCenter(x)) ** 2) / (riverHalf(x) * riverHalf(x) * 2.4));
      color.lerp(bank, wet * 0.45);
      const speckle = (hash(ix * 13.1 + iz * 7.7) - 0.5) * 0.04 * (1 - haze);
      color.offsetHSL(0, 0, speckle);
      colors.push(color.r, color.g, color.b);
    }
  }
  for (let iz = 0; iz < nz; iz += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const a = iz * (nx + 1) + ix;
      indices.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const grass = pixelTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = "#6a7270";
    ctx.fillRect(0, 0, w, h);
    const clumps = ["#5e6868", "#727a78", "#66706e", "#586264", "#747c7a"];
    for (let k = 0; k < 90; k += 1) {
      const x = Math.floor(hash(k * 1.7) * w);
      const y = Math.floor(hash(k * 2.9) * h);
      const s = 2 + Math.floor(hash(k * 4.3) * 4);
      ctx.fillStyle = clumps[k % clumps.length] ?? "#c3d4ae";
      ctx.fillRect(x, y, s, s - 1);
    }
    ctx.fillStyle = "rgba(40,52,56,0.35)";
    for (let k = 0; k < 40; k += 1) {
      ctx.fillRect(Math.floor(hash(k * 6.1) * w), Math.floor(hash(k * 8.3) * h), 1, 2 + (k % 3));
    }
  });
  scene.add(new Mesh(geometry, new MeshBasicMaterial({ map: grass, vertexColors: true })));
  buildTrees(scene);
}

/**
 * Instanced pines on the banks, larger and darker near the porch, paler toward the haze.
 *
 * `scene` receives the trunks and three crown layers. Returns nothing. Adds
 * those instanced meshes when at least one tree found a bank.
 */
function buildTrees(scene: Scene): void {
  const spots: Array<{ x: number; y: number; z: number; s: number; dist: number }> = [];
  for (let i = 0; i < 220; i += 1) {
    const dist = 8 + hash(i * 2.3) * 175;
    const x = PORCH_CENTER.x + dist;
    const side = hash(i * 4.1) < 0.5 ? -1 : 1;
    const ridge = 9 + hash(i * 6.7) * 22;
    const z = riverCenter(x) + side * ridge + (hash(i * 8.9) - 0.5) * 7;
    // Keep trunks off the water and a strip of wet bank.
    if (Math.abs(z - riverCenter(x)) < riverHalf(x) + 2.4) {
      continue;
    }
    const y = heightAt(x, z);
    const crest = y - Math.max(heightAt(x + 4, z), heightAt(x - 4, z), heightAt(x, z + 4), heightAt(x, z - 4));
    // A hollow sits the trunk below its neighbours. Drop most of those so the
    // bank does not look sunken.
    if (crest < -0.05 && hash(i * 1.7) > 0.4) {
      continue;
    }
    // Past 95 metres the pines are already small. Thin them so the haze is not
    // a solid wall of cones.
    if (dist > 95 && hash(i * 3.3) > 0.5) {
      continue;
    }
    const s = (dist < 36 ? 1 : dist < 85 ? 0.62 : 0.36) * (0.7 + hash(i * 9.1) * 0.55);
    spots.push({ x, y, z, s, dist });
  }
  const n = spots.length;
  if (n === 0) {
    return;
  }
  const trunkMat = new MeshBasicMaterial({ color: 0xffffff });
  const leafMat = new MeshBasicMaterial({ color: 0xffffff });
  const trunks = new InstancedMesh(new CylinderGeometry(0.045, 0.07, 1, 5), trunkMat, n);
  const low = new InstancedMesh(new ConeGeometry(0.85, 1.5, 6), leafMat, n);
  const mid = new InstancedMesh(new ConeGeometry(0.62, 1.25, 6), leafMat, n);
  const tip = new InstancedMesh(new ConeGeometry(0.36, 1.05, 5), leafMat, n);
  const dummy = new Object3D();
  const leaf = new Color();
  const wood = new Color();
  spots.forEach((spot, i) => {
    const haze = Math.min(1, spot.dist / 160);
    leaf.set(0x14281c).lerp(new Color(0x3a5878), haze);
    wood.set(0x24180e).lerp(new Color(0x3a4860), haze);
    const h = 3.4 * spot.s;
    dummy.position.set(spot.x, spot.y + h * 0.18, spot.z);
    dummy.scale.set(spot.s * 0.72, h * 0.46, spot.s * 0.72);
    dummy.rotation.set(0, hash(i) * 6, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    trunks.setColorAt(i, wood);
    dummy.position.set(spot.x, spot.y + h * 0.42, spot.z);
    dummy.scale.set(spot.s * 1.15, h * 0.42, spot.s * 1.15);
    dummy.updateMatrix();
    low.setMatrixAt(i, dummy.matrix);
    low.setColorAt(i, leaf);
    dummy.position.set(spot.x, spot.y + h * 0.68, spot.z);
    dummy.scale.set(spot.s * 0.85, h * 0.36, spot.s * 0.85);
    dummy.updateMatrix();
    mid.setMatrixAt(i, dummy.matrix);
    mid.setColorAt(i, leaf);
    dummy.position.set(spot.x, spot.y + h * 0.9, spot.z);
    dummy.scale.set(spot.s * 0.5, h * 0.3, spot.s * 0.5);
    dummy.updateMatrix();
    tip.setMatrixAt(i, dummy.matrix);
    tip.setColorAt(i, leaf);
  });
  scene.add(trunks, low, mid, tip);
}

/**
 * The lake and river ribbon, with a ripple texture and a second pass for the moon glint.
 *
 * Takes no parameters. Returns the water mesh and the two maps the hall
 * scrolls. Builds the ribbon. Does not add it to the scene.
 */
function buildRiver(): { mesh: Mesh; ripples: Texture; glint: Texture } {
  const x0 = PORCH_CENTER.x + PORCH_RADIUS + 0.55;
  const x1 = ROOM.east + 205;
  const steps = 140;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const edge = new Color(0x06141c);
  const skyTint = new Color(0x14344a);
  const glint = new Color(0xd7e6f6);
  // Three vertices across: two banks and a brighter centre for the moon path.
  for (let i = 0; i <= steps; i += 1) {
    const x = x0 + ((x1 - x0) * i) / steps;
    const cx = riverCenter(x);
    const ahead = riverCenter(x + 1.2) - cx;
    const len = Math.hypot(1.2, ahead) || 1;
    const px = -ahead / len;
    const pz = 1.2 / len;
    const half = riverHalf(x);
    const y = waterY(x) + 0.02;
    const haze = Math.min(1, Math.max(0, (x - PORCH_CENTER.x) / 170));
    const across = [-1, -0.5, 0, 0.5, 1];
    for (const side of across) {
      const wobble = Math.abs(side) === 1 ? (hash(i * 2.7 + side * 9) - 0.5) * 0.28 : 0;
      const s = side + wobble;
      positions.push(x + px * half * s, y, cx + pz * half * s);
      uvs.push((side * 0.5 + 0.5) * 4, i * 0.28);
      const glitter = Math.exp(-((side * side) / 0.02));
      const tone = edge.clone().lerp(skyTint, 0.45).lerp(glint, glitter * 0.9).lerp(HORIZON, haze * haze * 0.28);
      colors.push(tone.r, tone.g, tone.b);
    }
  }
  const cols = 5;
  for (let i = 0; i < steps; i += 1) {
    for (let c = 0; c < cols - 1; c += 1) {
      const a = i * cols + c;
      indices.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const ripples = pixelTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = "#1a2836";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const wave = Math.sin(y * 0.45 + Math.sin(x * 0.35) * 1.6);
        const speck = hash(x * 1.3 + y * 4.1);
        if (wave > 0.62 && speck > 0.72) {
          ctx.fillStyle = "rgba(210,230,245,0.55)";
          ctx.fillRect(x, y, 1, 1);
        } else if (speck > 0.88) {
          ctx.fillStyle = "rgba(8,14,22,0.65)";
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  });
  ripples.magFilter = LinearFilter;
  ripples.minFilter = LinearFilter;
  ripples.generateMipmaps = true;
  const body = new Mesh(
    geometry,
    new MeshBasicMaterial({
      map: ripples,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      side: DoubleSide,
      toneMapped: false,
    }),
  );
  // Glint is a second pass on the same ribbon: a soft centre sheen.
  const glintMap = pixelTexture(32, 32, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const u = x / (w - 1);
        const band = Math.exp(-(((u - 0.5) * (u - 0.5)) / 0.012));
        const speck = hash(x * 2.2 + y * 5.3);
        const wave = Math.sin(y * 0.7 + x * 0.2) > 0.2 ? 1 : 0.45;
        const a = band * wave * (0.35 + speck * 0.65);
        if (a > 0.08) {
          ctx.fillStyle = `rgba(220,236,255,${Math.min(1, a).toFixed(2)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  });
  glintMap.wrapS = ClampToEdgeWrapping;
  glintMap.magFilter = LinearFilter;
  glintMap.minFilter = LinearFilter;
  const glintMesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      map: glintMap,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      opacity: 0.28,
      side: DoubleSide,
      toneMapped: false,
      fog: true,
    }),
  );
  glintMesh.position.y = 0.03;
  body.add(glintMesh);
  return { mesh: body, ripples, glint: glintMap };
}

/**
 * A few flattened stones along the near banks.
 *
 * `scene` receives the rocks. Returns nothing. Adds eight stones to `scene`.
 */
function addShoreRocks(scene: Scene): void {
  const stone = new MeshLambertMaterial({ color: 0x6e6860, flatShading: true });
  const x0 = PORCH_CENTER.x + PORCH_RADIUS + 1.5;
  for (let i = 0; i < 8; i += 1) {
    const x = x0 + i * 4.2;
    const side = i % 2 === 0 ? 1 : -1;
    const cx = riverCenter(x);
    const half = riverHalf(x);
    const ahead = riverCenter(x + 1.2) - cx;
    const len = Math.hypot(1.2, ahead) || 1;
    const px = -ahead / len;
    const pz = 1.2 / len;
    const rock = new Mesh(new SphereGeometry(0.75 + (i % 3) * 0.28, 6, 5), stone);
    rock.scale.set(1.4, 0.58, 1.1);
    // The river bends, so a z offset would miss the bank. Push each stone out
    // along the water normal, just past the edge. Alternate sides so both
    // near shores get a rock.
    rock.position.set(x + px * half * side * 1.02, 0.22, cx + pz * half * side * 1.02);
    scene.add(rock);
  }
}

/**
 * The night sky dome, the moon and its halo, the horizon glow, and the stars.
 *
 * `scene` receives the night-sky group. Returns nothing. Adds that group to
 * `scene`. The group is named night-sky so a later hide of the built cabin
 * can lift the dome, moon, and stars onto the scene and keep the night.
 */
function buildSky(scene: Scene): void {
  const nightSky = new Group();
  nightSky.name = "night-sky";
  const skyTex = pixelTexture(64, 128, (ctx, w, h) => {
    for (let y = 0; y < h; y += 1) {
      const t = y / (h - 1);
      // Top of the canvas is the zenith. The horizon sits a little below the middle.
      const horizon = Math.exp(-(((t - 0.62) * (t - 0.62)) / 0.012));
      const night = t < 0.62 ? t / 0.62 : 1;
      const r = Math.round(8 + night * 18 + horizon * 150);
      const g = Math.round(12 + night * 28 + horizon * 168);
      const b = Math.round(28 + night * 36 + horizon * 150);
      ctx.fillStyle = `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)})`;
      ctx.fillRect(0, y, w, 1);
    }
  });
  const sky = new Mesh(
    new SphereGeometry(280, 28, 18),
    new MeshBasicMaterial({ map: skyTex, side: BackSide, fog: false, toneMapped: false }),
  );
  skyTex.magFilter = LinearFilter;
  skyTex.minFilter = LinearFilter;
  skyTex.generateMipmaps = true;
  // The dome sits east of the hall, over the valley, so the porch and the
  // patio look into the night instead of the scene background.
  sky.position.set(ROOM.east + 36, 6, WINDOW_Z - 4);
  nightSky.add(sky);

  const moon = new Mesh(
    new SphereGeometry(2.55, 20, 16),
    new MeshBasicMaterial({ color: 0xfff8e4, fog: false, toneMapped: false }),
  );
  moon.name = "night-moon";
  // MOON_AT is high over the front gable, just right of the peak on the
  // start screen, and still in the upper third of the porch view.
  moon.position.set(MOON_AT.x, MOON_AT.y, MOON_AT.z);
  nightSky.add(moon);

  const haloTex = pixelTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,248,220,0.95)");
    g.addColorStop(0.18, "rgba(255,236,190,0.45)");
    g.addColorStop(0.45, "rgba(180,200,230,0.16)");
    g.addColorStop(1, "rgba(120,150,190,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  haloTex.wrapS = ClampToEdgeWrapping;
  haloTex.wrapT = ClampToEdgeWrapping;
  haloTex.magFilter = LinearFilter;
  haloTex.minFilter = LinearFilter;
  haloTex.generateMipmaps = true;
  const halo = new Mesh(
    new CircleGeometry(8.5, 32),
    new MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    }),
  );
  halo.name = "night-moon-halo";
  halo.position.set(MOON_AT.x, MOON_AT.y, MOON_AT.z);
  // The halo is a disc. Face it toward the glass doors so the porch sees
  // the glow around the moon instead of an edge.
  halo.lookAt(ROOM.east - 2, 3, WINDOW_Z);
  nightSky.add(halo);

  const horizonTex = pixelTexture(8, 32, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,244,220,0)");
    g.addColorStop(0.45, "rgba(255,236,200,0.55)");
    g.addColorStop(1, "rgba(160,190,220,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const horizonGlow = new Mesh(
    new CircleGeometry(1, 20),
    new MeshBasicMaterial({
      map: horizonTex,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      toneMapped: false,
      opacity: 0.55,
    }),
  );
  horizonGlow.scale.set(70, 16, 1);
  // Sit the glow on the river far east, facing the porch, so the valley
  // ends in a pale band rather than a hard cut against the dome.
  horizonGlow.position.set(ROOM.east + 95, 3.2, riverCenter(ROOM.east + 95));
  horizonGlow.lookAt(PORCH_CENTER.x, 1.6, PORCH_CENTER.z);
  nightSky.add(horizonGlow);

  /**
   * Scatters points on the upper half of the sky dome.
   *
   * `count` is how many stars to try. `size` is the point size. `color` is
   * the tint. `seed` starts this field's generator. Returns nothing. Adds a
   * Points mesh to the night-sky group. Stars below y 16 are skipped so they
   * stay out of the horizon glow.
   */
  const placeStars = (count: number, size: number, color: number, seed: number): void => {
    const starPositions: number[] = [];
    let s = seed;
    /**
     * The next value from this star field's seed.
     *
     * Takes no parameters. Returns a value in 0..1 and advances the seed.
     * Does not place a star.
     */
    const rand = (): number => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    for (let i = 0; i < count; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(1 - rand() * 0.72);
      const radius = 250;
      const cx = ROOM.east + 36;
      const cy = 6;
      const cz = WINDOW_Z - 4;
      const y = cy + radius * Math.cos(phi);
      if (y < 16) {
        // Keep stars above the horizon glow. A low star would sit in that
        // pale band and read as a speck on the valley.
        continue;
      }
      starPositions.push(
        cx + radius * Math.sin(phi) * Math.cos(theta),
        y,
        cz + radius * Math.sin(phi) * Math.sin(theta),
      );
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(starPositions, 3));
    nightSky.add(new Points(
      geo,
      new PointsMaterial({
        color,
        size,
        sizeAttenuation: false,
        fog: false,
        toneMapped: false,
      }),
    ));
  };
  placeStars(520, 1.35, 0xd5def2, 17);
  placeStars(90, 2.4, 0xfff6dd, 53);
  scene.add(nightSky);
}

/**
 * The hall's rubble texture, used on the cabin's stone skin.
 *
 * Takes no parameters. Returns the material. Starts a texture load.
 */
function cabinStone(): MeshLambertMaterial {
  const tex = new TextureLoader().load(wallStoneUrl);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = NearestFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  return new MeshLambertMaterial({ map: tex, color: 0xb6bcc6 });
}

/**
 * A small pixel-stone material for the path slabs.
 *
 * Takes no parameters. Returns the material. Paints a canvas.
 */
function stoneMaterial(): MeshLambertMaterial {
  const tex = pixelTexture(32, 32, (ctx, w, h) => {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const n = hash(x * 4.1 + y * 9.3);
        const tone = 78 + Math.floor(n * 46);
        ctx.fillStyle = `rgb(${tone - 8},${tone - 4},${tone - 14})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.strokeStyle = "#3a322c";
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i += 1) {
      ctx.strokeRect((i * 9) % 26, (i * 7) % 22, 11, 8);
    }
  });
  return new MeshLambertMaterial({ map: tex, color: 0xd2c6ba });
}

/**
 * One round log post, standing on the ground.
 *
 * `scene` receives the post. `x` and `z` are its floor place. `postH` is
 * its height. Returns nothing. Adds the post to `scene`.
 */
function addPorchPost(scene: Scene, x: number, z: number, postH: number): void {
  const log = logMaterial(PORCH_WOOD);
  const post = new Mesh(new CylinderGeometry(0.12, 0.18, postH, 8), log);
  post.position.set(x, postH / 2, z);
  scene.add(post);
}

/**
 * A pine of stacked cones. Returns the crown so the hall can sway it.
 *
 * `scene` receives the tree. `x` and `z` are its floor place. `h` is its
 * height. Returns the crown group. Adds the tree to `scene`.
 */
function addPine(scene: Scene, x: number, z: number, h: number): Group {
  const trunkRadius = Math.max(0.08, h * 0.011);
  const trunkHeight = h * 0.36;
  const crownRadius = h * 0.15;
  const root = new Group();
  root.position.set(x, 0, z);
  const trunk = new Mesh(
    new CylinderGeometry(trunkRadius * 0.55, trunkRadius, trunkHeight, 6),
    new MeshLambertMaterial({ color: 0x3a2a1c }),
  );
  trunk.position.y = trunkHeight / 2;
  root.add(trunk);
  const crown = new Group();
  crown.position.y = trunkHeight * 0.82;
  crown.userData.sway = hash(x * 3.1 + z);
  const leaf = new MeshLambertMaterial({ color: 0x1c3828, flatShading: true });
  const dark = new MeshLambertMaterial({ color: 0x12261c, flatShading: true });
  const layers: Array<[number, number, number, MeshLambertMaterial, number, number]> = [
    [0.0, 0.22, 1.12, dark, 0.32, 0.08],
    [0.18, 0.2, 0.8, leaf, -0.26, 0.2],
    [0.36, 0.17, 0.54, leaf, 0.16, -0.18],
    [0.52, 0.14, 0.32, dark, -0.08, 0.1],
    [0.68, 0.11, 0.15, leaf, 0.03, 0],
  ];
  for (const [sy, sh, sr, material, ox, oz] of layers) {
    const cone = new Mesh(new ConeGeometry(crownRadius * sr, h * sh, 6), material);
    cone.position.set(ox, h * sy, oz);
    crown.add(cone);
  }
  root.add(crown);
  scene.add(root);
  return crown;
}

/**
 * The stone triangle that fills one gable.
 *
 * `scene` receives the gable. `z0` is the near face. `depth` is how far the
 * fill runs. `material` is the stone. Returns nothing. Adds the mesh to
 * `scene`.
 */
function addGable(scene: Scene, z0: number, depth: number, material: MeshLambertMaterial): void {
  const half = 3.72;
  const y0 = 3.7;
  const y1 = 5.52;
  const z1 = z0 + depth;
  const positions = new Float32Array([
    -half, y0, z1, half, y0, z1, 0, y1, z1,
    -half, y0, z0, half, y0, z0, 0, y1, z0,
  ]);
  // The wall tile is 2.8 m by 1.4 m. These UVs lay that tile across a 6.96 m
  // by 2.12 m face, so the gable rubble stays the same size as the stone piers.
  const uvs = new Float32Array([
    0, 0, 6.96 / 2.8, 0, 3.48 / 2.8, 2.12 / 1.4,
    0, 0, 6.96 / 2.8, 0, 3.48 / 2.8, 2.12 / 1.4,
  ]);
  const indices = [
    0, 2, 1, 3, 4, 5,
    0, 3, 5, 0, 5, 2,
    1, 2, 5, 1, 5, 4,
    0, 1, 4, 0, 4, 3,
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const fill = material.clone();
  fill.side = DoubleSide;
  // Pull the fill toward the camera so it does not fight the roof or the wall.
  // The barge boards use a stronger offset and stay in front.
  fill.polygonOffset = true;
  fill.polygonOffsetFactor = -1;
  fill.polygonOffsetUnits = -1;
  scene.add(new Mesh(geometry, fill));
}

/**
 * A stone box, textured at the wall's tile size.
 *
 * `scene` receives the panel. `x`, `y`, and `z` are its centre. `w`, `h`,
 * and `d` are its size. `material` is the stone. Returns nothing. Adds the
 * panel to `scene`.
 */
function stonePanel(
  scene: Scene,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  material: MeshLambertMaterial,
): void {
    const panel = timberBox(w, h, d, material, 2.8, 1.4);
  panel.position.set(x, y, z);
  scene.add(panel);
}

/**
 * The south face of the cabin: posts, roof, gable timbers, stone piers, and the two
 * glowing windows.
 *
 * `scene` receives the front house. Returns nothing. Adds the posts, roof,
 * gables, stone, windows, and warm window lights to `scene`.
 */
function buildFrontHouse(scene: Scene): void {
  // Stone skin and posts sit outside the interior wall, with a gap, so the faces never coincide.
  const timber = logMaterial(HOUSE_WOOD);
  const beam = logMaterial(HOUSE_WOOD);
  const zFace = FRONT_POST_Z;
  const eavesY = roofY(ROOF_HOUSE_HALF);
  const peakY = ROOF_PEAK_Y;
  for (const x of [-3.2, -0.78, 0.78, 3.2]) {
    const post = new Mesh(new BoxGeometry(0.32, eavesY - 0.15, FRONT_POST_DEPTH), timber);
    post.position.set(x, (eavesY - 0.15) / 2 + 0.08, zFace);
    scene.add(post);
  }
  const plate = new Mesh(new BoxGeometry(ROOF_HOUSE_HALF * 2 + 0.15, 0.28, FRONT_POST_DEPTH), beam);
  plate.position.set(0, eavesY, zFace);
  scene.add(plate);
  const z0 = ROOM.back - 0.95;
  const z1 = ROOM.front + 1.08;
  const depth = z1 - z0;
  const cz = (z0 + z1) / 2;
  const roofMat = plankMaterial(0xa08060);
  addSlope(scene, -ROOF_HOUSE_HALF, 0, cz, depth, roofMat);
  addSlope(scene, 0, ROOF_HOUSE_HALF, cz, depth, roofMat);
  // Same plane and the same front edge, continued past the east wall over the side porch.
  const porchOuter = PORCH_OUTER_X + 0.6;
  addSlope(scene, ROOF_HOUSE_HALF, porchOuter, cz, depth, roofMat);
  const bargeMat = beam.clone();
  bargeMat.polygonOffset = true;
  bargeMat.polygonOffsetFactor = -2;
  bargeMat.polygonOffsetUnits = -2;
  addSlope(scene, -ROOF_HOUSE_HALF, 0, z1 + 0.06, 0.22, bargeMat, 0.22);
  addSlope(scene, 0, porchOuter, z1 + 0.06, 0.22, bargeMat, 0.22);
  const eave = timberBox(0.22, 0.2, depth, beam, 0.34);
  eave.position.set(porchOuter - 0.05, roofY(porchOuter), cz);
  scene.add(eave);
  const houseStone = cabinStone();
  addGable(scene, ROOM.front + 0.46, 0.2, houseStone);
  addGable(scene, ROOM.back - 0.72, 0.18, houseStone);
  const crossZ = ROOM.front + 0.84;
  const tie = timberBox(7.6, 0.26, 0.24, timber, 0.28);
  tie.position.set(0, eavesY, crossZ);
  scene.add(tie);
  gableMember(scene, -2.15, 4.15, 0.45, 5.25, crossZ, timber);
  gableMember(scene, 2.15, 4.15, -0.45, 5.25, crossZ, timber);
  const collar = timberBox(2.4, 0.16, 0.16, timber, 0.28);
  collar.position.set(0, 4.55, crossZ);
  scene.add(collar);
  const king = timberBox(0.28, 0.85, 0.28, beam);
  king.position.set(0, peakY - 0.2, zFace + 0.08);
  scene.add(king);
  const ridge = timberBox(0.36, 0.22, depth, beam, 0.4);
  ridge.position.set(0, peakY + 0.08, cz);
  scene.add(ridge);
  const stone = houseStone;
  const faceZ = FRONT_STONE_Z;
  const stoneOuter = faceZ + FRONT_STONE_DEPTH / 2;
  const pierH = eavesY - 0.16;
  stonePanel(scene, -2.05, pierH / 2, faceZ, 2.7, pierH, FRONT_STONE_DEPTH, stone);
  stonePanel(scene, 2.05, pierH / 2, faceZ, 2.7, pierH, FRONT_STONE_DEPTH, stone);
  stonePanel(scene, 0, (2.28 + eavesY - 0.08) / 2, faceZ, 1.4, eavesY - 0.08 - 2.28, FRONT_STONE_DEPTH, stone);

  const frame = timber;
  const casingZ = stoneOuter + 0.12;
  for (const x of [-1.7, 1.7]) {
    const casing = new Mesh(new BoxGeometry(0.98, 1.08, 0.1), frame);
    casing.position.set(x, 1.5, casingZ);
    scene.add(casing);
    const glass = new Mesh(
      new BoxGeometry(0.74, 0.8, 0.04),
      new MeshBasicMaterial({ color: 0xffb15a, fog: false, toneMapped: false }),
    );
    glass.position.set(x, 1.5, casingZ + 0.04);
    scene.add(glass);
    const mullion = new Mesh(new BoxGeometry(0.045, 0.8, 0.05), frame);
    mullion.position.set(x, 1.5, casingZ + 0.06);
    scene.add(mullion);
    const rail = new Mesh(new BoxGeometry(0.74, 0.045, 0.05), frame);
    rail.position.set(x, 1.5, casingZ + 0.06);
    scene.add(rail);
    const warm = new PointLight(0xff9944, 2.4, 5.5, 1.6);
    warm.position.set(x, 1.55, stoneOuter + 0.45);
    scene.add(warm);
  }
}

/**
 * A diagonal timber in the front gable, from one end to the other.
 *
 * `scene` receives the timber. `x0`, `y0`, `x1`, and `y1` are the ends.
 * `z` is its depth. `material` is the wood. Returns nothing. Adds the
 * timber to `scene`.
 */
function gableMember(
  scene: Scene,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
  material: MeshLambertMaterial,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const member = timberBox(Math.hypot(dx, dy), 0.16, 0.16, material, 0.28);
  member.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
  member.rotation.z = Math.atan2(dy, dx);
  scene.add(member);
}

/**
 * Low ridges behind the cabin and the pines in front of it. Returns the pine crowns.
 *
 * `scene` receives the ridges and pines. Returns the pine crowns so the hall
 * can sway them. Adds the meshes to `scene`.
 */
function buildFrontWilds(scene: Scene): Group[] {
  const ridge = new MeshLambertMaterial({ color: 0x24344c, flatShading: true });
  const snow = new MeshLambertMaterial({ color: 0x9aadc0, flatShading: true });
  // Behind and beside the cabin, so the front door and the porch still look
  // into open night. The far ridge at z -68 closes the skyline.
  const ranges: Array<[number, number, number, number]> = [
    [-42, 2, 24, 16],
    [22, -30, 22, 18],
    [-32, -46, 36, 12],
    [8, -54, 44, 13],
    [46, -40, 38, 11],
    [-4, -68, 50, 12],
  ];
  for (const [x, z, radius, height] of ranges) {
    const scale = ridgeScale(radius, height);
    const body = new Mesh(new SphereGeometry(1, 14, 10), ridge);
    body.scale.set(scale.x, scale.y, scale.z);
    body.position.set(x, scale.y * 0.28, z);
    scene.add(body);
    const cap = new Mesh(new SphereGeometry(1, 10, 8), snow);
    cap.scale.set(scale.x * 0.42, scale.y * 0.22, scale.z * 0.4);
    cap.position.set(x, scale.y * 0.62, z);
    scene.add(cap);
  }

  // Flank the steps and the cabin sides. Leave the door, the path, and the
  // porch deck open. Heights sit above the 5.7 m peak.
  const pinesAt: Array<[number, number, number]> = [
    [-11.5, ROOM.front + 6.5, 13.5],
    [-15.2, ROOM.front + 12, 11.2],
    [-10.4, ROOM.front - 2.2, 15.4],
    [14.5, ROOM.front + 7.5, 12.8],
    [18.2, ROOM.front + 13, 14.6],
    [-18, 2.4, 16.2],
    [22, -2, 15.2],
    [-22, ROOM.front + 8, 12.4],
    [26, ROOM.front - 6, 13.6],
  ];
  const pines: Group[] = [];
  for (const [x, z, h] of pinesAt) {
    pines.push(addPine(scene, x, z, h));
  }
  return pines;
}

/**
 * Shrubs and grass clumps along the front deck.
 *
 * `scene` receives the clumps. `deckZ1` is the front edge of the deck.
 * Returns nothing. Adds the shrubs and blades to `scene`.
 */
function addFrontFoliage(scene: Scene, deckZ1: number): void {
  const grass = new MeshLambertMaterial({ color: 0x3d5a32, flatShading: true });
  const bush = new MeshLambertMaterial({ color: 0x244232, flatShading: true });
  const dark = new MeshLambertMaterial({ color: 0x1a3324, flatShading: true });
  // Beside the stairs and the path, and at the west wall and the porch wrap.
  // The door line stays clear.
  const clumps: Array<[number, number, number]> = [
    [-2.6, deckZ1 + 0.15, 0.7],
    [2.35, deckZ1 + 0.05, 0.65],
    [-3.5, ROOM.front + 1.1, 0.85],
    [PORCH_OUTER_X + 0.35, ROOM.front + 1.4, 0.9],
    [-1.7, deckZ1 + 2.3, 0.55],
    [1.55, deckZ1 + 2.45, 0.6],
    [-3.1, deckZ1 + 2.1, 0.75],
    [2.8, deckZ1 + 1.6, 0.8],
    [PORCH_OUTER_X + 0.55, PORCH_Z1 + 0.4, 0.7],
    [-4.2, ROOM.front + 3.4, 1],
  ];
  for (const [x, z, scale] of clumps) {
    // The larger corner clumps use the darker bush so those masses read as shade.
    const shrub = new Mesh(new ConeGeometry(0.42 * scale, 0.55 * scale, 6), scale > 0.8 ? dark : bush);
    shrub.position.set(x, 0.22 * scale, z);
    scene.add(shrub);
    const top = new Mesh(new SphereGeometry(0.22 * scale, 6, 5), bush);
    top.position.set(x, 0.42 * scale, z);
    scene.add(top);
    for (const [dx, dz] of [[0.18, 0.08], [-0.16, 0.1], [0.05, -0.16]] as const) {
      const blade = new Mesh(new ConeGeometry(0.08, 0.28, 4), grass);
      blade.position.set(x + dx * scale, 0.12, z + dz * scale);
      scene.add(blade);
    }
  }
}

/**
 * The front deck, the three steps, the rails, the path, and the lanterns by the door.
 *
 * `scene` receives the approach. Returns nothing. Adds the yard, deck,
 * steps, rails, path, foliage, and a cool fill light to `scene`.
 */
function buildFrontApproach(scene: Scene): void {
  // Front porch + stairs under the night gate plate (blueprint south edge).
  const yard = new Mesh(
    new BoxGeometry(80, 0.2, 70),
    new MeshLambertMaterial({ color: 0x1a2820 }),
  );
  yard.position.set(-8, -0.28, 8);
  scene.add(yard);

  const plank = plankMaterial(PORCH_WOOD);
  const log = logMaterial(PORCH_WOOD);
  const deckZ0 = ROOM.front + 0.38;
  const deckZ1 = ROOM.front + 2.55;
  const frontX1 = PORCH_INNER_X - 0.02;
  const front = timberBox(frontX1 - -3.55, 0.18, deckZ1 - deckZ0, plank, 0.32);
  front.position.set((-3.55 + frontX1) / 2, 0.09, (deckZ0 + deckZ1) / 2);
  scene.add(front);
  const returnX0 = PORCH_INNER_X;
  const returnX1 = PORCH_OUTER_X - 0.04;
  const returnZ0 = PORCH_Z1 + 0.02;
  const wrap = timberBox(returnX1 - returnX0, 0.18, deckZ1 - returnZ0, plank, 0.32);
  wrap.position.set((returnX0 + returnX1) / 2, 0.09, (returnZ0 + deckZ1) / 2);
  scene.add(wrap);
  const floorY = 0.18;
  const cornerX = returnX1 - 0.16;
  const cornerZ = ROOM.front + 0.9;
  const cornerBeam = roofY(cornerX) - 0.12;
  const cornerH = cornerBeam + 0.06 - floorY;
  const cornerPost = new Mesh(new CylinderGeometry(0.16, 0.22, cornerH, 8), log);
  cornerPost.position.set(cornerX, floorY + cornerH / 2, cornerZ);
  scene.add(cornerPost);
  const cornerCap = new Mesh(new CylinderGeometry(0.2, 0.18, 0.06, 8), log);
  cornerCap.position.set(cornerX, cornerBeam + 0.12, cornerZ);
  scene.add(cornerCap);
  const innerX = returnX0 + 0.28;
  const innerH = Math.max(1.8, roofY(innerX) - 0.2);
  const innerPost = new Mesh(new CylinderGeometry(0.16, 0.22, innerH, 8), log);
  innerPost.position.set(innerX, innerH / 2, ROOM.front + 0.9);
  scene.add(innerPost);
  // Three descending stairs centered on the door. The stand is just past the lowest one.
  const steps = [
    [2.1, 0.02, 0.46, deckZ1 + 0.28],
    [1.85, -0.05, 0.44, deckZ1 + 0.72],
    [1.6, -0.12, 0.42, deckZ1 + 1.14],
  ] as const;
  for (const [w, y, d, z] of steps) {
    const step = timberBox(w, 0.1, d, plank, 0.32);
    step.position.set(FRONT_DOOR_X, y, z);
    scene.add(step);
  }

  addPorchPost(scene, -3.2, ROOM.front + 0.55, 1.55);
  addPorchPost(scene, returnX1 - 0.35, ROOM.front + 0.7, 1.55);
  const railSpan = deckZ1 - deckZ0 - 0.2;
  for (const px of [-3.32, returnX1 - 0.16]) {
    if (px > 0) {
      const z0 = deckZ0 + 0.1;
      const z1 = deckZ1 - 0.1;
      const gap = 0.24;
      for (const y of [0.48, 0.92]) {
        const near = cornerZ - gap;
        const far = cornerZ + gap;
        roundRail(scene, px, y, (z0 + near) / 2, near - z0, "z", log);
        roundRail(scene, px, y, (far + z1) / 2, z1 - far, "z", log);
      }
    } else {
      for (const y of [0.48, 0.92]) {
        roundRail(scene, px, y, (deckZ0 + deckZ1) / 2, railSpan, "z", log);
      }
    }
    const count = px < 0 ? 5 : 6;
    for (let i = 0; i < count; i += 1) {
      const bz = deckZ0 + 0.25 + i * (railSpan / count);
      if (px > 0 && Math.abs(bz - cornerZ) < 0.32) {
        continue;
      }
      const bal = new Mesh(new CylinderGeometry(0.05, 0.055, 0.62, 8), log);
      bal.position.set(px, 0.5, bz);
      scene.add(bal);
    }
  }
  for (const [x0, x1] of [
    [-3.32, -1.15],
    [1.15, 3.32],
    [3.32, returnX1 - 0.16],
  ] as const) {
    for (const y of [0.48, 0.92]) {
      roundRail(scene, (x0 + x1) / 2, y, deckZ1 - 0.1, x1 - x0, "x", log);
    }
  }
  for (const [px, pz] of [
    [-3.32, deckZ0 + 0.1],
    [-3.32, deckZ1 - 0.1],
    [-1.15, deckZ1 - 0.1],
    [1.15, deckZ1 - 0.1],
    [3.32, deckZ1 - 0.1],
    [returnX1 - 0.16, deckZ1 - 0.1],
    [returnX1 - 0.16, returnZ0],
  ] as const) {
    const post = new Mesh(new CylinderGeometry(0.075, 0.09, 1.08, 10), log);
    post.position.set(px, 0.54, pz);
    scene.add(post);
  }

  const path = stoneMaterial();
  const slabs = [
    [1.15, 0.08, 0.55, deckZ1 + 1.55],
    [0.95, 0.07, 0.5, deckZ1 + 2.15],
    [0.8, 0.07, 0.46, deckZ1 + 2.7],
  ] as const;
  for (const [w, h, d, z] of slabs) {
    const slab = timberBox(w, h, d, path, 0.28);
    slab.position.set(FRONT_DOOR_X + (hash(z) - 0.5) * 0.12, 0.04, z);
    slab.rotation.y = (hash(z + 3) - 0.5) * 0.18;
    scene.add(slab);
  }
  addFrontFoliage(scene, deckZ1);

  const moonFill = new PointLight(0xb7c6e4, 1.15, 9, 1.4);
  moonFill.position.set(FRONT_DOOR_X, 3.3, ROOM.front + 4.8);
  scene.add(moonFill);
}

/**
 * The fieldstone stack above the back wall, and the soft smoke puffs that rise from it.
 *
 * `scene` receives the stack and the puffs. Returns the smoke meshes so the
 * hall can lift them. Adds them to `scene`.
 */
function buildChimneySmoke(scene: Scene): Mesh[] {
  // Fieldstone stack above the back wall, with soft rising smoke puffs for the night plate.
  const stone = new MeshLambertMaterial({ color: 0x5a524c });
  const stack = new Mesh(new BoxGeometry(0.95, 2.6, 0.85), stone);
  stack.position.set(0.15, 4.7, ROOM.back - 0.2);
  scene.add(stack);
  const cap = new Mesh(new BoxGeometry(1.12, 0.14, 1.0), stone);
  cap.position.set(0.15, 6.05, ROOM.back - 0.2);
  scene.add(cap);
  const flue = new Mesh(new BoxGeometry(0.42, 0.35, 0.42), new MeshLambertMaterial({ color: 0x2a2622 }));
  flue.position.set(0.15, 6.28, ROOM.back - 0.2);
  scene.add(flue);

  const smoke: Mesh[] = [];
  const puffMat = new MeshBasicMaterial({
    color: 0xb8b0a4,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  for (let i = 0; i < 5; i += 1) {
    const puff = new Mesh(new SphereGeometry(0.22 + i * 0.04, 8, 6), puffMat.clone());
    puff.position.set(0.15 + (i % 2) * 0.05, 6.45 + i * 0.28, ROOM.back - 0.25 - i * 0.05);
    puff.userData.smokeIndex = i;
    scene.add(puff);
    smoke.push(puff);
  }
  return smoke;
}

/**
 * Builds the cabin, the valley, and the sky. Returns the water, lanterns, smoke, and pines
 * the hall animates.
 *
 * `scene` receives the built cabin. Returns the water maps, river, porch
 * lantern hang, empty lantern lists, smoke, and pine crowns. Adds a group
 * named built-cabin. Cabin meshes go into cabin-body. The valley, pines,
 * river, rocks, and night sky go into the outer group. Restores `scene.add`
 * even if a build throws.
 */
export function buildOutside(scene: Scene): OutsideExtras {
  const root = new Group();
  root.name = "built-cabin";
  const body = new Group();
  body.name = "cabin-body";
  root.add(body);
  const addToScene = scene.add.bind(scene);
  let intoBody = false;
  /**
   * Sends each new mesh to the cabin body or the yard root, depending on intoBody.
   *
   * `objects` are the meshes just built. Returns `scene`. Parents each object
   * under cabin-body or built-cabin. Does not add them to the scene itself.
   */
  scene.add = ((...objects: Object3D[]) => {
    const host = intoBody ? body : root;
    for (const object of objects) {
      host.add(object);
    }
    return scene;
  }) as Scene["add"];
  try {
    intoBody = true;
    const lanternAt = buildPorch(scene);
    intoBody = false;
    buildTerrain(scene);
    intoBody = true;
    buildFrontApproach(scene);
    buildFrontHouse(scene);
    intoBody = false;
    const pines = buildFrontWilds(scene);
    intoBody = true;
    const smoke = buildChimneySmoke(scene);
    intoBody = false;
    const river = buildRiver();
    scene.add(river.mesh);
    addShoreRocks(scene);
    // The sky starts under built-cabin. Hiding that cabin would hide the
    // night unless the named group is later lifted onto the scene.
    buildSky(scene);
    return {
      waterMaps: [river.ripples, river.glint],
      river: river.mesh,
      lanternAt,
      frontLanterns: [],
      sconceLights: [],
      smoke,
      pines,
    };
  } finally {
    scene.add = addToScene;
    addToScene(root);
  }
}
