import {
  BoxGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  TorusGeometry,
  type Material,
  type Texture,
} from "three";
import { glassLeafYaw } from "./door-entry.ts";

/** Opening width of the cabin glass doors, in metres. The wall hole uses the same width. */
export const DOOR_OPEN_W = 1.56;

/** Jamb thickness of the cabin glass doors, in metres. */
export const DOOR_JAMB = 0.16;

/** Head height of the cabin glass doors, in metres. The wall hole stops just above this. */
export const DOOR_HEAD = 2.44;

const DOOR_DEPTH = 0.26;
const FRAME_X = 0.04;
const FRAME_TINT = 0x66564a;
const BEAM_TILE_W = 1.1;
const BEAM_TILE_H = 0.16;
const GLASS_OPACITY = 0.06;
const GLASS_TINT = 0xd5e4f2;
const GLASS_REFLECT = 0.2;
const WINDOW_FROST = 0;

/**
 * The cabin's double glass doors: two hinged leaves in a timber frame. The room
 * and a placed piece share this group. Local +x is outward.
 */
export type GlassDoors = {
  root: Group;
  left: Group;
  right: Group;
  glass: MeshBasicMaterial;
  reflect: MeshBasicMaterial;
  frost: MeshBasicMaterial;
};

/**
 * True when a canvas can be painted. Unit tests have no document, and the
 * timbers still have the right size without the painted maps.
 *
 * Takes no parameters. Returns true when `document` exists. Does not paint.
 */
function canPaint(): boolean {
  return typeof document !== "undefined";
}

/**
 * A flat-shaded Lambert material. The map is omitted when there is none.
 *
 * `color` is the tint. `map` is an optional texture. Returns the material.
 * Does not add it to a mesh.
 */
function lambert(color: number, map?: Texture): MeshLambertMaterial {
  return new MeshLambertMaterial({
    color,
    ...(map ? { map } : {}),
    flatShading: true,
  });
}

/**
 * Scales each box face's UVs by its size so the beam tile keeps one size in metres.
 *
 * `geometry` is the box. `w`, `h`, and `d` are its size in metres. Returns
 * nothing. Writes the UVs on `geometry`.
 */
function worldUvs(geometry: BoxGeometry, w: number, h: number, d: number): void {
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
    const [spanU, spanV] = spans[face] ?? [w, h];
    for (let i = face * 4; i < face * 4 + 4; i += 1) {
      uv.setXY(i, (uv.getX(i) * spanU) / BEAM_TILE_W, (uv.getY(i) * spanV) / BEAM_TILE_H);
    }
  }
  uv.needsUpdate = true;
}

/**
 * The smoked-oak beam grain, or nothing when there is no page to load it on.
 *
 * Takes no parameters. Returns the texture, or undefined when there is no
 * document or the tile file is missing. Starts a texture load when the file
 * is found.
 */
function beamTexture(): Texture | undefined {
  if (!canPaint()) {
    return undefined;
  }
  const files = import.meta.glob("../art/hall/wooden-ceiling-beams/beam-smoked-oak-tile.png", {
    query: "?url",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  const url = Object.values(files)[0];
  if (!url) {
    return undefined;
  }
  const texture = new TextureLoader().load(url);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

/**
 * A nearest-filtered canvas. Returns nothing when there is no document.
 *
 * `width` and `height` are the canvas size in pixels. `paint` draws the
 * tile. Returns the texture, or undefined when there is no document or no
 * 2d context. Creates a canvas when it can paint.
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
 * Builds the cabin glass doors. The group's origin is on the floor at the
 * middle of the opening, so a placed piece stands where it is dropped and the
 * room moves the group onto the east wall.
 *
 * Takes no parameters. Returns the root, both leaves, and the glass, reflect,
 * and frost materials. Builds meshes and, when a document exists, paints the
 * maps. Does not add the group to a scene.
 */
export function makeGlassDoors(): GlassDoors {
  const root = new Group();
  root.name = "glass-doors";
  const frameMat = lambert(FRAME_TINT, beamTexture());
  const doorIron = lambert(0x5c5a5c);
  const glass = new MeshBasicMaterial({
    color: GLASS_TINT,
    transparent: true,
    opacity: GLASS_OPACITY,
    depthWrite: false,
    side: DoubleSide,
    fog: false,
  });
  const reflectMap = paintedTexture(4, 32, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(186,214,236,0.85)");
    g.addColorStop(0.42, "rgba(170,190,210,0.08)");
    g.addColorStop(0.7, "rgba(255,176,96,0.28)");
    g.addColorStop(1, "rgba(255,150,70,0.5)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const reflect = new MeshBasicMaterial({
    ...(reflectMap ? { map: reflectMap } : {}),
    transparent: true,
    opacity: GLASS_REFLECT,
    depthWrite: false,
    fog: false,
  });
  const frostMap = paintedTexture(35, 56, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const corners: Array<[number, number, number]> = [
      [0, 0, 13],
      [0, h, 15],
      [w, h, 9],
      [w, 0, 7],
    ];
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let a = 0;
        for (const [cx, cy, r] of corners) {
          const d = Math.hypot(x - cx, y - cy);
          const n = ((x * 13 + y * 7) % 11) / 11;
          a = Math.max(a, 1 - d / (r * (0.75 + n * 0.5)));
        }
        if (a > 0) {
          const sparkle = (x * 5 + y * 3) % 7 === 0 ? 0.25 : 0;
          ctx.fillStyle = `rgba(222,236,255,${Math.min(0.9, a * 0.85 + sparkle).toFixed(3)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  });
  const frost = new MeshBasicMaterial({
    ...(frostMap ? { map: frostMap } : {}),
    transparent: true,
    opacity: WINDOW_FROST,
    depthWrite: false,
    side: DoubleSide,
    fog: false,
  });

  /**
   * One timber of the frame, in the door group's local space.
   *
   * `w`, `h`, and `d` are the timber size. `x`, `y`, and `z` are its place
   * in the door group. Returns nothing. Adds the mesh to the root.
   */
  const frameBox = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
    const geometry = new BoxGeometry(w, h, d);
    worldUvs(geometry, w, h, d);
    const mesh = new Mesh(geometry, frameMat);
    mesh.position.set(x, y, z);
    root.add(mesh);
  };
  const jambZ = DOOR_OPEN_W / 2 + DOOR_JAMB / 2;
  frameBox(DOOR_DEPTH, DOOR_HEAD + 0.12, DOOR_JAMB, FRAME_X, (DOOR_HEAD + 0.12) / 2, -jambZ);
  frameBox(DOOR_DEPTH, DOOR_HEAD + 0.12, DOOR_JAMB, FRAME_X, (DOOR_HEAD + 0.12) / 2, jambZ);
  frameBox(DOOR_DEPTH + 0.02, 0.2, DOOR_OPEN_W + DOOR_JAMB * 2 + 0.04, FRAME_X, DOOR_HEAD + 0.08, 0);
  frameBox(DOOR_DEPTH + 0.06, 0.05, DOOR_OPEN_W + DOOR_JAMB * 2, FRAME_X - 0.02, 0.025, 0);
  frameBox(0.62, 0.04, DOOR_OPEN_W + DOOR_JAMB * 2 + 0.12, -0.18, 0.02, 0);

  const leafW = DOOR_OPEN_W / 2 - 0.01;
  const leafH = DOOR_HEAD - 0.07;
  const leafBottom = 0.05;

  /**
   * One glass-door leaf. sign is +1 when the leaf grows toward +z; positive hinge
   * yaw swings it outward.
   *
   * `hingeZ` is the hinge on the opening. `sign` is +1 for the leaf that
   * grows toward +z and -1 for the other. Returns the hinge group. Adds the
   * leaf to the root. Positive yaw on that hinge swings the free edge toward
   * local +x, which is outward.
   */
  const makeLeaf = (hingeZ: number, sign: number): Group => {
    const hinge = new Group();
    hinge.position.set(FRAME_X, 0, hingeZ);
    const stile = 0.09;
    const depth = 0.07;
    const zMid = sign * (leafW / 2);
    /**
     * A timber stile or rail on the door leaf.
     *
     * `w`, `h`, and `d` are the timber size. `x`, `y`, and `z` are its place
     * on the hinge. Returns nothing. Adds the mesh to the hinge.
     */
    const bar = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
      const geometry = new BoxGeometry(w, h, d);
      worldUvs(geometry, w, h, d);
      const mesh = new Mesh(geometry, frameMat);
      mesh.position.set(x, y, z);
      hinge.add(mesh);
    };
    bar(depth, leafH, stile, 0, leafBottom + leafH / 2, sign * (stile / 2));
    bar(depth, leafH, stile, 0, leafBottom + leafH / 2, sign * (leafW - stile / 2));
    const railW = leafW - stile;
    bar(depth, 0.16, railW, 0, leafBottom + 0.08, zMid);
    bar(depth, 0.12, railW, 0, leafBottom + leafH - 0.06, zMid);
    bar(depth, 0.08, railW, 0, leafBottom + leafH * 0.46, zMid);
    const paneW = railW - 0.02;
    /**
     * A glass pane and its faint reflection, facing into the room.
     *
     * `h` is the pane height. `y` is its centre. Returns nothing. Adds the
     * pane and the shine to the hinge.
     */
    const addPane = (h: number, y: number): void => {
      const pane = new Mesh(new PlaneGeometry(paneW, h), glass);
      pane.rotation.y = -Math.PI / 2;
      pane.position.set(-0.005, y, zMid);
      hinge.add(pane);
      const shine = new Mesh(new PlaneGeometry(paneW, h), reflect);
      shine.rotation.y = -Math.PI / 2;
      shine.position.set(-0.012, y, zMid);
      hinge.add(shine);
    };
    addPane(leafH * 0.42, leafBottom + leafH * 0.72);
    addPane(leafH * 0.32, leafBottom + leafH * 0.24);
    const handleY = 1.05;
    const handleZ = sign * (leafW - stile / 2);
    const backplate = new Mesh(new BoxGeometry(0.012, 0.16, 0.07), doorIron);
    backplate.position.set(-depth / 2 - 0.008, handleY, handleZ);
    hinge.add(backplate);
    const ring = new Mesh(new TorusGeometry(0.055, 0.011, 6, 14), doorIron);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(-depth / 2 - 0.03, handleY, handleZ);
    hinge.add(ring);
    root.add(hinge);
    return hinge;
  };

  // Left hinge on -z with sign +1, right hinge on +z with sign -1. Each leaf
  // grows toward the meeting stile, so the pair meets in the middle when shut.
  const left = makeLeaf(-DOOR_OPEN_W / 2, 1);
  const right = makeLeaf(DOOR_OPEN_W / 2, -1);
  root.userData.glassDoor = true;
  root.userData.left = left;
  root.userData.right = right;
  root.userData.glass = glass;
  root.userData.reflect = reflect;
  root.userData.frost = frost;
  root.userData.glassOpacity = GLASS_OPACITY;
  root.userData.reflectOpacity = GLASS_REFLECT;
  root.userData.frostOpacity = WINDOW_FROST;
  return { root, left, right, glass, reflect, frost };
}

/**
 * Writes an opacity onto a material when it has one.
 *
 * `material` is the value stored on the door. `opacity` is the new opacity.
 * Returns nothing. Writes `opacity` when the material has a numeric one.
 * Leaves any other value alone.
 */
function setOpacity(material: unknown, opacity: number): void {
  if (material instanceof Object && "opacity" in material && typeof (material as Material).opacity === "number") {
    (material as Material).opacity = opacity;
  }
}

/**
 * Opens or shuts one pair the way the cabin does. The left leaf yaws outward and
 * the right leaf yaws the other way, and the glass fades as the leaves swing.
 *
 * `root` is the glass-door group. `open` is how far the pair has swung, 0
 * shut and 1 fully open. Returns nothing. Turns the leaves and fades the
 * glass, reflection, and frost. A root that is not a glass door is left
 * alone.
 */
export function setGlassOpen(root: Object3D, open: number): void {
  if (root.userData.glassDoor !== true) {
    return;
  }
  const yaw = glassLeafYaw(open);
  const left = root.userData.left;
  const right = root.userData.right;
  if (left instanceof Object3D) {
    left.rotation.y = yaw.left;
  }
  if (right instanceof Object3D) {
    // The right leaf takes the opposite yaw so both free edges swing onto
    // the porch instead of one leaf opening into the room.
    right.rotation.y = yaw.right;
  }
  const fade = 1 - Math.min(1, Math.max(0, open));
  const glassOpacity = root.userData.glassOpacity;
  const reflectOpacity = root.userData.reflectOpacity;
  const frostOpacity = root.userData.frostOpacity;
  // Glass fades as the leaves swing, so an open pair does not keep a pane
  // across the walk.
  setOpacity(root.userData.glass, (typeof glassOpacity === "number" ? glassOpacity : 0) * fade);
  setOpacity(root.userData.reflect, (typeof reflectOpacity === "number" ? reflectOpacity : 0) * fade);
  setOpacity(root.userData.frost, (typeof frostOpacity === "number" ? frostOpacity : 0) * fade);
}
