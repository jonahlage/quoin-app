import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Material,
  type Texture,
} from "three";
import { ROOM } from "./hall-frame.ts";

/** Fire light strength. The room's flicker subtracts a little and adds a slow sine. */
export const CABIN_FIRE_INTENSITY = 38;

/** Mantel underside, metres. Candles and jars in the room sit on this shelf. */
export const MANTEL_Y = 1.5;

/** Front face of the chimney breast. The room's log pile and tools stand just in front of it. */
export const BREAST_FRONT_Z = ROOM.back + 0.78;

/**
 * World x of the hearth centre. The piece itself is built around its own origin,
 * and the room shifts the group here so the hearth stays on the north wall.
 */
export const CABIN_FIRE_X = 0.05;

/**
 * World z of the hearth-slab centre. Pair with CABIN_FIRE_X when the room places
 * the group; a builder drop uses the group's own origin instead.
 */
export const CABIN_FIRE_Z = ROOM.back + 0.495;

const BREAST_W = 2.9;
const FIREBOX_W = 1.7;
const FIREBOX_H = 1.24;
const FIRE_SCALE = 1.25;
const DEER_SIZE = 1.36;
const DEER_Y = 2.36;
const HOOD_TOP_W = 1.85;
const HOOD_SETBACK = 0.14;
const BREAST_TILE_W = 3.2;
const BREAST_TILE_H = 1.6;
const BREAST_TINT = 0x424249;
const HEARTH_TINT = 0x48484c;
const BEAM_TILE_W = 1.1;
const BEAM_TILE_H = 1.1;
const FIRE_RANGE = 6.5;

/** The hearth the room and the builder share: stone, fire, light, and the deer mount. */
export type CabinFire = {
  root: Group;
  light: PointLight;
  flames: Mesh[];
  emberMaterial: MeshBasicMaterial;
};

/**
 * True when a canvas can be painted.
 *
 * Takes no parameters. Returns true when a document exists. Unit tests have
 * no document, and the stone boxes still have the right size without the
 * painted maps. Does not paint anything.
 */
function canPaint(): boolean {
  return typeof document !== "undefined";
}

/**
 * A flat Lambert material.
 *
 * `color` is the tint. `map` is an optional texture. `emissive` is an optional
 * glow, and defaults to black. Returns the material. The map is omitted when
 * there is none, so three.js does not warn and the tests can build the mesh
 * without a page. Does not add the material to a mesh.
 */
function flatLambert(color: number, map?: Texture, emissive?: number): MeshLambertMaterial {
  return new MeshLambertMaterial({
    color,
    ...(map ? { map } : {}),
    emissive: emissive ?? 0x000000,
    flatShading: true,
  });
}

/**
 * Paints a nearest-filtered canvas.
 *
 * `width` and `height` are the canvas size in pixels. `paint` draws the tile.
 * Returns the texture, or undefined when there is no document or no 2d
 * context, so the tests skip the textures and still get the boxes. Creates a
 * canvas when a page is present.
 */
function paintedTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): CanvasTexture | undefined {
  if (!canPaint()) {
    return undefined;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return undefined;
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
 * A fixed 0..1 series for the ember and ash speckles, so the bed looks the same
 * every time the hearth is built.
 *
 * `start` is the seed. Returns a function that yields the next 0-to-1 value.
 * Each call advances the stored seed. Does not paint a canvas.
 */
function seeded(start: number): () => number {
  let seed = start;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/**
 * The hall images the hearth uses.
 *
 * Takes no parameters. Returns the four image URLs, or null when there is no
 * document or any file is missing. They stay behind the document check so the
 * unit tests, which have no page, can still build the mesh. Does not load the
 * textures.
 */
function hearthArt(): { breast: string; fire: string; deer: string; beam: string } | null {
  if (!canPaint()) {
    return null;
  }
  const files = import.meta.glob("../art/hall/**/*.png", {
    query: "?url",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  /**
   * The bundled URL for one hall image, found by the file name at the end of
   * the glob path. `name` is that file name. Returns the URL, or undefined
   * when no globbed path ends with it. Does not load the image.
   */
  const url = (name: string): string | undefined =>
    Object.entries(files).find(([path]) => path.endsWith("/" + name))?.[1];
  const breast = url("stone-breast-tile.png");
  const fire = url("fire.png");
  const deer = url("deer-head-mount.png");
  const beam = url("beam-smoked-oak-tile.png");
  if (!breast || !fire || !deer || !beam) {
    return null;
  }
  return { breast, fire, deer, beam };
}

/**
 * A repeating image. The breast, the mantel grain, and the flame sprite all
 * load this way so the builder hearth matches the room.
 *
 * `url` is the image. `nearest` is true for pixel stone and false for a
 * softer flame or beam. Returns the texture. Starts the load. Does not wait
 * for the image to arrive.
 */
function loadImage(url: string, nearest: boolean): Texture {
  const texture = new TextureLoader().load(url);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = nearest ? NearestFilter : LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

/**
 * Scales a box's UVs to the breast's stone size, so the chimney stones stay
 * larger than the wall rubble.
 *
 * `geometry` is the box. `w`, `h`, and `d` are its size. `tileW` and `tileH`
 * are the world size of one texture tile. Returns nothing. Writes the UV
 * attribute. Face order is +x, -x, +y, -y, +z, -z, so each face uses the two
 * spans that lie on it.
 */
function stoneUvs(geometry: BoxGeometry, w: number, h: number, d: number, tileW: number, tileH: number): void {
  const uv = geometry.getAttribute("uv");
  const spans: Array<[number, number]> = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < 6; face += 1) {
    const [spanU, spanV] = spans[face] ?? [w, h];
    for (let i = face * 4; i < face * 4 + 4; i += 1) {
      uv.setXY(i, (uv.getX(i) * spanU) / tileW, (uv.getY(i) * spanV) / tileH);
    }
  }
  uv.needsUpdate = true;
}

/**
 * The hearth slab's stone. The front-door step uses it too, so the threshold
 * matches the fireplace.
 *
 * Takes no parameters. Returns a Lambert material, with the breast tile when
 * the hall art is available. Does not add the material to a mesh.
 */
export function hearthStoneMaterial(): MeshLambertMaterial {
  const art = hearthArt();
  return flatLambert(HEARTH_TINT, art ? loadImage(art.breast, true) : undefined);
}

/**
 * The old cabin fireplace, in local metres.
 *
 * `logWood` is an optional log material. When omitted, the logs use a flat
 * brown. Returns the group, the fire light, the flame meshes, and the ember
 * material. The group's origin is the centre of the hearth slab on the floor,
 * so a placed piece stands where it is dropped and the room moves the group
 * to the north wall. Builds every mesh onto that group.
 */
export function makeCabinFire(logWood?: Material): CabinFire {
  const root = new Group();
  root.name = "cabin-fire";
  const art = hearthArt();
  const breastTex = art ? loadImage(art.breast, true) : undefined;
  const breastStone = flatLambert(BREAST_TINT, breastTex);
  const hearthStone = flatLambert(HEARTH_TINT, breastTex);
  const iron = flatLambert(0x2a2624);
  const wood = logWood ?? flatLambert(0x6a4324);
  const brickTex = paintedTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = "#24140e";
    ctx.fillRect(0, 0, w, h);
    const tones = ["#6a2c1a", "#7a3420", "#5e2616", "#843a22", "#6e301c", "#5a2414"];
    let k = 0;
    for (let y = 0; y < h; y += 8) {
      const offset = (y / 8) % 2 === 0 ? 0 : 8;
      for (let x = -offset; x < w; x += 16) {
        ctx.fillStyle = tones[k % tones.length] ?? "#6a2c1a";
        k += 5;
        ctx.fillRect(x + 1, y + 1, 15, 6);
        ctx.fillStyle = "rgba(255,170,110,0.22)";
        ctx.fillRect(x + 1, y + 1, 15, 1);
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.fillRect(x + 1, y + 6, 15, 1);
        if (k % 7 === 0) {
          ctx.fillStyle = "rgba(0,0,0,0.25)";
          ctx.fillRect(x + 4 + (k % 9), y + 3, 2, 1);
        }
      }
    }
    const heat = ctx.createLinearGradient(0, h, 0, h * 0.4);
    heat.addColorStop(0, "rgba(255,120,40,0.28)");
    heat.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = heat;
    ctx.fillRect(0, 0, w, h);
    const soot = ctx.createLinearGradient(0, 0, 0, h * 0.7);
    soot.addColorStop(0, "rgba(8,5,3,0.8)");
    soot.addColorStop(1, "rgba(10,6,4,0)");
    ctx.fillStyle = soot;
    ctx.fillRect(0, 0, w, h);
  });
  if (brickTex) {
    brickTex.repeat.set(2, 2);
  }
  const brick = new MeshLambertMaterial({
    ...(brickTex ? { map: brickTex } : {}),
    color: 0x6a2c1a,
    side: BackSide,
    flatShading: true,
    emissive: 0x2a0c04,
  });

  /**
   * A chimney or hearth box. World coordinates are shifted onto the group's
   * origin, which is the centre of the hearth slab.
   *
   * `x0` through `z1` are the box corners in world metres. `material` is the
   * stone or hearth finish. Returns nothing. Adds the mesh to the hearth
   * group, with x and z moved so the slab centre sits on the origin.
   */
  function block(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: Material): void {
    const w = x1 - x0;
    const h = y1 - y0;
    const d = z1 - z0;
    const geometry = new BoxGeometry(w, h, d);
    stoneUvs(geometry, w, h, d, BREAST_TILE_W, BREAST_TILE_H);
    const mesh = new Mesh(geometry, material);
    mesh.position.set((x0 + x1) / 2 - CABIN_FIRE_X, (y0 + y1) / 2, (z0 + z1) / 2 - CABIN_FIRE_Z);
    root.add(mesh);
  }

  const openL = CABIN_FIRE_X - FIREBOX_W / 2;
  const openR = CABIN_FIRE_X + FIREBOX_W / 2;
  const openTop = 0.06 + FIREBOX_H;
  const breastL = CABIN_FIRE_X - BREAST_W / 2;
  const breastR = CABIN_FIRE_X + BREAST_W / 2;
  const backZ = ROOM.back - 0.24;
  // The slab runs past the breast so the hearth reads as a stone pad, and
  // the two cheeks plus the lintel leave the firebox open.
  block(breastL - 0.15, breastR + 0.15, 0, 0.06, backZ, BREAST_FRONT_Z + 0.45, hearthStone);
  block(breastL, openL, 0.06, MANTEL_Y, backZ, BREAST_FRONT_Z, breastStone);
  block(openR, breastR, 0.06, MANTEL_Y, backZ, BREAST_FRONT_Z, breastStone);
  block(openL, openR, openTop, MANTEL_Y, backZ, BREAST_FRONT_Z, breastStone);

  const hoodY0 = MANTEL_Y + 0.14;
  const hoodY1 = 3.09;
  const hoodFront = BREAST_FRONT_Z - 0.12;
  {
    const w = BREAST_W;
    const h = hoodY1 - hoodY0;
    const d = hoodFront - backZ;
    const geometry = new BoxGeometry(w, h, d);
    stoneUvs(geometry, w, h, d, BREAST_TILE_W, BREAST_TILE_H);
    const pos = geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i += 1) {
      if (pos.getY(i) > 0) {
        // The hood narrows toward the chimney, and the front face leans
        // back, so the breast tapers instead of staying a square stack.
        pos.setX(i, pos.getX(i) * (HOOD_TOP_W / w));
        if (pos.getZ(i) > 0) {
          pos.setZ(i, pos.getZ(i) - HOOD_SETBACK);
        }
      }
    }
    geometry.computeVertexNormals();
    const hood = new Mesh(geometry, breastStone);
    hood.position.set(0, (hoodY0 + hoodY1) / 2, (backZ + hoodFront) / 2 - CABIN_FIRE_Z);
    root.add(hood);
  }

  /**
   * Front face of the hood at height y. The face leans back, so the deer mount
   * sits on the stone instead of floating in front of it.
   *
   * `y` is the world height. Returns the local z of that face before the
   * group origin shift. Does not move a mesh.
   */
  const hoodFaceZ = (y: number): number => hoodFront - HOOD_SETBACK * ((y - hoodY0) / (hoodY1 - hoodY0));

  const firebox = new Mesh(new BoxGeometry(FIREBOX_W - 0.01, FIREBOX_H - 0.005, 0.6), brick);
  firebox.position.set(0, 0.06 + FIREBOX_H / 2 + 0.0025, BREAST_FRONT_Z - 0.3 - CABIN_FIRE_Z);
  root.add(firebox);

  const mantelGeometry = new BoxGeometry(BREAST_W + 0.3, 0.16, 0.36);
  stoneUvs(mantelGeometry, BREAST_W + 0.3, 0.16, 0.36, BEAM_TILE_W, BEAM_TILE_H);
  const beamTex = art ? loadImage(art.beam, false) : undefined;
  const mantel = new Mesh(mantelGeometry, flatLambert(0xb8a490, beamTex));
  mantel.position.set(0, MANTEL_Y + 0.07, BREAST_FRONT_Z - 0.09 - CABIN_FIRE_Z);
  root.add(mantel);

  const fireZ = BREAST_FRONT_Z - 0.3;
  for (const x of [CABIN_FIRE_X - 0.43 * FIRE_SCALE, CABIN_FIRE_X + 0.43 * FIRE_SCALE]) {
    const andiron = new Mesh(new BoxGeometry(0.035, 0.2, 0.34), iron);
    andiron.position.set(x - CABIN_FIRE_X, 0.16, fireZ - CABIN_FIRE_Z);
    root.add(andiron);
  }
  const rail = new Mesh(new BoxGeometry(0.95 * FIRE_SCALE, 0.03, 0.03), iron);
  rail.position.set(0, 0.2, fireZ + 0.16 - CABIN_FIRE_Z);
  root.add(rail);
  for (const [dz, yaw, lift] of [[-0.08, 0.12, 0.03], [0.08, -0.18, 0], [0, 0.05, 0.12]] as const) {
    const log = new Mesh(new CylinderGeometry(0.07 * FIRE_SCALE, 0.075 * FIRE_SCALE, 0.95 * FIRE_SCALE, 7), wood);
    log.rotation.set(0, yaw, Math.PI / 2);
    log.position.set(0, 0.18 + lift, fireZ + dz - CABIN_FIRE_Z);
    root.add(log);
  }

  const flameMap = art ? loadImage(art.fire, false) : undefined;
  const flameMat = new MeshBasicMaterial({
    ...(flameMap ? { map: flameMap } : {}),
    color: 0xffb060,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
  const flames: Mesh[] = [];
  const layers = [
    [0.05, 0.86, -0.12],
    [-0.25, 0.64, -0.04],
    [0.36, 0.66, -0.05],
    [-0.1, 0.48, 0.05],
    [0.22, 0.46, 0.07],
    [0.05, 0.4, 0.1],
  ] as const;
  for (const [fx, fsize, dz] of layers) {
    const size = fsize * FIRE_SCALE;
    const geometry = new PlaneGeometry(size, (size * 104) / 90);
    // Lift the plane so its foot sits on the logs rather than through them.
    geometry.translate(0, (size * 104) / 90 / 2, 0);
    const flame = new Mesh(geometry, flameMat);
    flame.position.set(CABIN_FIRE_X + (fx - CABIN_FIRE_X) * FIRE_SCALE - CABIN_FIRE_X, 0.16, fireZ + dz - CABIN_FIRE_Z);
    root.add(flame);
    flames.push(flame);
  }

  const emberTex = paintedTexture(32, 16, (ctx, w, h) => {
    ctx.fillStyle = "#1a0804";
    ctx.fillRect(0, 0, w, h);
    const rand = seeded(77);
    const hot = ["#ff6a1a", "#ff9a2a", "#c83a10", "#ffd060", "#8a2408"];
    for (let i = 0; i < 150; i += 1) {
      ctx.fillStyle = hot[Math.floor(rand() * hot.length)] ?? "#ff6a1a";
      ctx.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), 1 + Math.floor(rand() * 2), 1);
    }
  });
  const emberMaterial = new MeshBasicMaterial({
    ...(emberTex ? { map: emberTex } : {}),
    color: 0xff6a1a,
    toneMapped: false,
    fog: false,
  });
  const embers = new Mesh(new PlaneGeometry(1.05 * FIRE_SCALE, 0.42), emberMaterial);
  embers.rotation.x = -Math.PI / 2;
  embers.position.set(0, 0.075, fireZ - CABIN_FIRE_Z);
  root.add(embers);

  const ashTex = paintedTexture(32, 16, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rand = seeded(91);
    const greys = ["#6a6460", "#8a827a", "#4a4440", "#a49a90"];
    for (let i = 0; i < 260; i += 1) {
      const y = Math.floor(Math.pow(rand(), 1.8) * h);
      const x = Math.floor(w / 2 + (rand() - 0.5) * w * (0.55 + 0.45 * (1 - y / h)));
      ctx.fillStyle = greys[Math.floor(rand() * greys.length)] ?? "#6a6460";
      ctx.fillRect(x, y, 1, 1);
    }
  });
  if (ashTex) {
    const ash = new Mesh(
      new PlaneGeometry(1.3 * FIRE_SCALE, 0.34),
      new MeshLambertMaterial({ map: ashTex, alphaTest: 0.5, color: 0x8c8884 }),
    );
    ash.rotation.x = -Math.PI / 2;
    // Ash sits on the slab in front of the firebox, a little lower than the
    // ember bed, so it reads as spill rather than as more coals.
    ash.position.set(0, 0.062, BREAST_FRONT_Z + 0.15 - CABIN_FIRE_Z);
    root.add(ash);
  }

  if (art) {
    const deerTex = loadImage(art.deer, false);
    deerTex.wrapS = RepeatWrapping;
    const deer = new Mesh(
      new PlaneGeometry(DEER_SIZE, (DEER_SIZE * 233) / 210),
      new MeshLambertMaterial({ map: deerTex, alphaTest: 0.5 }),
    );
    deer.position.set(0, DEER_Y, hoodFaceZ(DEER_Y) + 0.03 - CABIN_FIRE_Z);
    // Tip the mount with the hood lean, so the plaque stays on the stone.
    deer.rotation.x = -Math.atan2(HOOD_SETBACK, hoodY1 - hoodY0);
    root.add(deer);
  }

  const light = new PointLight(0xffb474, CABIN_FIRE_INTENSITY, FIRE_RANGE, 2);
  // The light sits in front of the firebox, into the room, so the glow
  // reaches the table rather than staying inside the stone.
  light.position.set(0, 0.62, ROOM.back + 1.35 - CABIN_FIRE_Z);
  light.userData.base = CABIN_FIRE_INTENSITY;
  root.add(light);
  return { root, light, flames, emberMaterial };
}
