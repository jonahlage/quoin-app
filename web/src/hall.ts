import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Timer,
  type Texture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  NoToneMapping,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Raycaster,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Intersection,
} from "three";
// Dark cool fieldstone: neutral slate and grey stones, with strong shading and near-black mortar,
// so the honey wood reads against the wall and the firelight is what warms the stone.
// The stones are large and rounded, with a dark mortar line.
import wallStoneUrl from "../art/hall/stone-wall/stone-wall-rubble-b23a-tile.png"; // Darker, higher-contrast rubble with dark-brown mortar, so the walls match the fire wall.
import wallStoneWarmUrl from "../art/hall/stone-wall/stone-wall-rubble-b22b-warm-tile.png"; // Darker stones and dark warm mortar on the walls beside the fireplace, so that side does not read pale.
// Warm dark-oak pixel planks (generated, 20 cm boards, staggered joints) replacing the grey-ish wooden-floor-tile.png.
import floorPlankUrl from "../art/hall/floor-planks-b21-tile.png"; // Longer boards, one butt joint per row, and a darker stain.
// Smoked-oak pixel boards and beam grain (generated, same style as the furniture boards, much darker) so the ceiling
// frames the room instead of glowing orange in the firelight.
import ceilingBoardsUrl from "../art/hall/wooden-ceiling-beams/ceiling-smoked-oak-b21-tile.png"; // Smoked oak with warm lit edges on the boards.
import beamGrainUrl from "../art/hall/wooden-ceiling-beams/beam-smoked-oak-tile.png";
import { outsideEarMix } from "./ambience-mix";
import { buildOutside } from "./outside";
import { canCross, doorApproach, doorView, DOOR_VIEW_PITCH, entryShows, fallbackFrontDoor, findPlacedDoor, placedHingeYaw, type PlacedDoor } from "./door-entry.ts";
import { guideWalk, type GuidePlace } from "./cabin-guide.ts";
import { deskFrame, framePoint, writingFrame } from "./writing-table.ts";
import { aimNightMoon, attachSavedYard, showBuiltMoon, showPatioMoon, tickSavedGlow, tickSavedWater } from "./yard-scene.ts";
import { holdArrivalCover } from "./arrival-cover.ts";
import fireSpriteUrl from "../art/hall/fire.png";
// Plain deep-crimson woven rug: fine brick-weave stitches, a darker border band and a thin tan line, no medallion.
// The border stays quiet: muted gold lines and a darker red edge, so it reads on the dark floor without a busy frame.
import rugUrl from "../art/hall/rug/red-rug-woven-b21.png"; // Softer border: muted gold lines, and a darker red edge blended in so the frame stays quiet.
import plantUrl from "../art/hall/potted-plant.png";
import pictureAUrl from "../art/hall/framed-pictures/framed-pictures-1.png";
import pictureBUrl from "../art/hall/framed-pictures/framed-pictures-2.png";
// Light honey/oak furniture wood: chunky pixel boards (low-res, nearest-upscaled, dark seams, bevel highlight, sparse
// grain, staggered end joints), generated seamless so furniture reads against the grey stone; beams stay dark.
import honeyBoardsUrl from "../art/hall/honey-boards-tile.png";
import { makeRoundTable, ROUND_TABLE_TOP } from "./round-table.ts";
import { makeBookcase, SHELF_FRONT, SHELF_SHIFT_Z } from "./bookcase.ts";
import { BREAST_FRONT_Z, CABIN_FIRE_INTENSITY, CABIN_FIRE_X, CABIN_FIRE_Z, MANTEL_Y, hearthStoneMaterial, makeCabinFire } from "./cabin-fire.ts";
import { DOOR_HEAD, DOOR_JAMB, DOOR_OPEN_W, makeGlassDoors, setGlassOpen } from "./glass-doors.ts";
import { makeWallLantern, WALL_LANTERN_LIGHT, WALL_LANTERN_W } from "./wall-lantern";
import { insideWalks, tableIgnores } from "./stance-chrome";
import {
  BEDROOM_DOOR_X,
  doorEntryBeats,
  doorThreshold,
  FRONT_DOOR_X,
  frontLook,
  flameDance,
  frontStand,
  lanternFlicker,
  frontThreshold,
  PAGE_EYE_M,
  PAGE_FOV,
  PAGE_PITCH,
  PORCH_OUTER_X,
  patioWalk,
  restPoint,
  ROOM,
  shelfLook,
  shelfStand,
  standLook,
  blendAngle,
  smoothstep,
  stepGaze,
  tableCenter,
  tableLook,
  tableStand,
  windowLook,
  WINDOW_Z,
  windowStand,
  yawToFace,
  type Gaze,
  type XZ,
} from "./hall-frame";
import {
  HOVER_BORDER_COLORS,
  HOVER_LIFT,
  HOVER_POP_S,
  SCROLL_LENGTH,
  SCROLL_RADIUS,
  SHELF_COLS,
  cubbyInnerHeight,
  draftSlotPositions,
  hoverBorderColor,
  nearestIndex,
  nextOpenSeat,
  nextSeatIn,
  shelfBayRanges,
  shelfFloorTops,
  HOVER_OUT,
  hoverPop,
} from "./shelf-layout";
import { carryPoint } from "./carry-shot";
import { hoverLightAt } from "./hover-light";
import { coinFlip } from "./coin-flip";
import { DRINK_LIFT_MS, drinkPose } from "./drink";
import {
  COIN_XZ,
  COIN_STACKS,
  INK_XZ,
  MUG_XZ,
  RAVEN_XZ,
  SCROLL_DEPTH,
  SCROLL_WIDTH,
  SCROLL_XZ,
} from "./table-layout";
import { INK_BLOCK_GAP, INK_BODY_SIZE, INK_LINE_GAP, INK_PAD_X, INK_TITLE_SIZE, INK_TITLE_Y, inkAdvance, inkHit, inkReveal, inkScroll, layoutInk } from "./parchment";
import { knifeDrop, sealPress, sealRollPose, sealUnrollPose } from "./seal-roll";
import { sendPose } from "./send-shot";

/**
 * A draft the hall can show: its id, the title painted on it, and an optional note.
 */
export type HallScroll = {
  id: string;
  title: string;
  note?: string;
};

/**
 * A rectangle in stage pixels, used to place the page UI over the open sheet.
 */
export type HallRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * Where the visitor is looking: the night gate, the stand, the shelf, the table, the
 * porch, or the open page.
 */
export type HallView = "gate" | "start" | "shelf" | "table" | "window" | "page";

/**
 * Callbacks the hall fires for scrolls, coins, a sip, the raven, view changes, footsteps,
 * and the front door.
 */
export type HallHooks = {
  onOpenScroll: (id: string) => void;
  onNewScroll: () => void;
  onCoin: () => void;
  onSip: () => void;
  onWing: () => void;
  onView: (view: HallView) => void;
  onFrame: () => void;
  onStep: () => void;
  onCrickets: (play: boolean) => void;
  onRead: () => void;
  onBreakSeal: () => void;
  onPlaceCaret: (field: "title" | "body", index: number) => void;
  onEnterDoor: () => void;
  onDoorShut: () => void;
};

/**
 * The handle mountHall returns. The desk drives walks, the open scroll, and the raven
 * through it.
 */
export type HallApi = {
  setScrolls: (rows: HallScroll[]) => void;
  carry: (id: string) => Promise<void>;
  presentDraft: (id: string) => void;
  browse: () => Promise<void>;
  goGate: (canEnter: boolean) => Promise<void>;
  setGateOpen: (canEnter: boolean) => void;
  shelveOpen: () => Promise<boolean>;
  shelfHasRoom: () => boolean;
  renameOpen: (title: string) => void;
  choosingShelf: () => boolean;
  cancelShelve: () => void;
  sealed: () => boolean;
  rollAndSeal: () => Promise<void>;
  deliverScroll: () => Promise<void>;
  finishSend: (sent: boolean) => void;
  setInk: (title: string, body: string, caret: number, field: "title" | "body", focused: boolean, font?: string) => void;
  scrollInk: (delta: number) => void;
  readPage: () => Promise<void>;
  placeSealed: (id: string) => void;
  breakSeal: () => Promise<void>;
  leavePage: () => Promise<void>;
  handToRaven: () => Promise<void>;
  arrive: () => Promise<void>;
  drink: () => void;
  drinking: () => boolean;
  scrollRect: () => HallRect | null;
  emptyAnchor: () => { left: number; top: number } | null;
  setWriting: (on: boolean) => void;
  view: () => HallView;
  busy: () => boolean;
  openId: () => string;
  ear: () => {
    x: number;
    y: number;
    z: number;
    fx: number;
    fy: number;
    fz: number;
    outdoors: number;
    front: number;
    porch: number;
  };
  hasScroll: () => boolean;
  showGuide: (place: GuidePlace) => Promise<void>;
  cancelGuide: () => void;
  goStart: () => Promise<void>;
  removeOpen: () => void;
};

const TABLE_TOP = ROUND_TABLE_TOP;
const EYE = 1.58;
// Default (stand) view. Eye height, lens, and downward pitch put the round table and chair in the foreground
// while the shelf and window stay at the frame edges. The stand point is restPoint in hall-frame.ts.
// Tuning: STAND_EYE (m), STAND_FOV (deg), STAND_PITCH (rad, positive looks down).
// Little yaw keeps the fireplace centred. Turning fully back toward it loses the shelf.
const STAND_EYE = 1.8; // Eye height in metres. Low enough that the table and chair fill the foreground.
const STAND_FOV = 60; // Stand-view lens in degrees. Wide enough for the shelf and the window casing.
const STAND_PITCH = 0.24; // Radians looking down. Keeps the ceiling from taking the top of the frame.
// The raven comes in through the open doors, just outside them at about handle height.
const OUTSIDE = { x: ROOM.east + 1.2, y: 1.7, z: WINDOW_Z };
// Derived room sizes (ROOM in hall-frame is the inner wall faces).
const ROOM_W = ROOM.east - ROOM.west;
const ROOM_D = ROOM.front - ROOM.back;
const ROOM_CX = (ROOM.east + ROOM.west) / 2;
const ROOM_CZ = (ROOM.front + ROOM.back) / 2;
const MUG_HOME = { x: MUG_XZ.x, y: TABLE_TOP, z: MUG_XZ.z };
// The raven sits on a small wooden perch left of centre, so it no longer blocks the fire in the default view.
const RAVEN_PERCH_H = 0.18;
const RAVEN_HOME = { x: RAVEN_XZ.x, y: TABLE_TOP + RAVEN_PERCH_H + 0.1, z: RAVEN_XZ.z };
const SCROLL_AT = { x: SCROLL_XZ.x, y: TABLE_TOP + 0.03, z: SCROLL_XZ.z };
// Open sheet on the table, long axis running away from the chair so the rolled ends sit at the
// near and far edges and their round ends face left and right. Width includes the roller knobs.
const OPEN_SHEET_W = 0.64;
const OPEN_SHEET_D = 1.02;
const DRINK_MS = 30_000;

type Place = "shelf" | "hand" | "table" | "raven";
type Shot = "gate" | "establish" | "stand" | "shelf" | "table" | "window" | "page" | "overhead";

type ScrollMesh = {
  id: string;
  title: string;
  note: string;
  root: Group;
  home: Vector3;
  rolled: Mesh;
  flat: Group;
  wax: Mesh;
  place: Place;
  cubby: number;
  seat: number;
  pop: number;
  sealed: boolean;
};

type Coin = {
  mesh: Mesh;
  index: number;
  home: Vector3;
  flipStart: number;
  flipMs: number;
};

type WalkJob = {
  kind: "walk";
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  viaX: number; // quadratic Bezier control point; the midpoint for a straight walk
  viaZ: number;
  lookX: number;
  lookZ: number;
  start: number;
  ms: number;
  resolve: () => void;
};

type TimedJob = {
  kind: "seal" | "unroll" | "drink" | "arrive" | "send";
  start: number;
  ms: number;
  resolve: () => void;
};

type TurnJob = {
  kind: "turn";
  fromYaw: number;
  toYaw: number;
  start: number;
  ms: number;
  resolve: () => void;
};

type Job = WalkJob | TimedJob | TurnJob;

/**
 * True when the visitor has asked the browser to reduce motion.
 *
 * Takes no parameters. Returns whether the reduce-motion media query matches.
 * Reads the browser preference and does not change the page.
 */
function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Resolves after a delay.
 *
 * `ms` is the wait in milliseconds. Returns a promise that settles when the
 * delay ends. A non-positive delay resolves at once. Schedules a timeout when
 * the delay is positive.
 */
function wait(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * The title shown on a shelf tip.
 *
 * `title` is the draft title. Returns the trimmed title, Untitled when it is
 * blank, and at most 32 characters. Does not change the draft.
 */
function clipTitle(title: string): string {
  const shown = title.trim().length > 0 ? title.trim() : "Untitled";
  return shown.length > 32 ? shown.slice(0, 32) : shown;
}

/**
 * True when two floor points are close.
 *
 * `from` and `to` are floor points. `radius` is the allowed distance in
 * metres. Returns whether the points are within that radius. Does not move
 * anything.
 */
function within(from: XZ, to: XZ, radius: number): boolean {
  return Math.hypot(from.x - to.x, from.z - to.z) <= radius;
}

/**
 * A nearest-filtered canvas texture.
 *
 * `width` and `height` are the canvas size in pixels. `paint` draws one tile
 * of pixel art. Returns the texture, set to repeat with nearest filtering and
 * no mipmaps. Throws when the canvas has no 2d context. Creates a canvas and
 * paints it.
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
 * The wax seal on a roll: a dark bird mark on a red disc.
 *
 * Takes no parameters. Returns a Lambert material with that painted map.
 * Creates a canvas and paints the seal. A missing 2d context still returns a
 * material, with an unpainted map.
 */
function ravenSealMaterial(): MeshLambertMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#9d1c2b";
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "#1a120e";
    ctx.beginPath();
    ctx.ellipse(32, 36, 16, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(46, 34);
    ctx.lineTo(60, 28);
    ctx.lineTo(48, 40);
    ctx.fill();
    ctx.fillStyle = "#f3e2c2";
    ctx.beginPath();
    ctx.arc(24, 34, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return new MeshLambertMaterial({ map: texture });
}

/**
 * An open sheet with a roller and wooden knobs at the near and far edges.
 *
 * `pageMat` is the material for the page plane. Returns the group that holds
 * the sheet, both rollers, the dowels, and the knobs. Builds those meshes and
 * does not add the group to the scene.
 */
function buildLaidScroll(pageMat: MeshLambertMaterial): Group {
  const group = new Group();
  const sheetW = SCROLL_WIDTH;
  const sheetD = SCROLL_DEPTH;
  const rollR = 0.032;
  const rollLen = sheetW + 0.05;
  const page = new Mesh(new PlaneGeometry(sheetW, sheetD), pageMat);
  page.name = "page";
  page.rotation.x = -Math.PI / 2;
  page.position.y = 0.006;
  group.add(page);
  const hide = lambert(0xd7b483);
  const wood = lambert(0x4a3018);
  for (const end of [-1, 1]) {
    const z = end * (sheetD / 2 - 0.01);
    const roll = new Mesh(new CylinderGeometry(rollR, rollR * 0.94, rollLen, 18), hide);
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, rollR * 0.82, z);
    group.add(roll);
    const dowel = new Mesh(new CylinderGeometry(0.007, 0.007, rollLen + 0.08, 8), wood);
    dowel.rotation.z = Math.PI / 2;
    dowel.position.set(0, rollR * 0.82, z);
    group.add(dowel);
    for (const side of [-1, 1]) {
      const knob = new Mesh(new SphereGeometry(0.015, 8, 6), wood);
      knob.position.set(side * (rollLen / 2 + 0.01), rollR * 0.82, z);
      group.add(knob);
    }
  }

  return group;
}

/**
 * A flat-shaded Lambert material.
 *
 * `color` is the base colour. `map` is an optional texture. `emissive` is an
 * optional glow colour and defaults to black. Returns the material. The map
 * is omitted when there is none, so three.js does not warn. Does not add the
 * material to a mesh.
 */
function lambert(color: number, map?: Texture, emissive?: number): MeshLambertMaterial {
  return new MeshLambertMaterial({
    color,
    // Only pass map when there is one: three.js warns "parameter 'map' has value of undefined" for every untextured call.
    ...(map ? { map } : {}),
    emissive: emissive ?? 0x000000,
    flatShading: true,
  });
}

// The shelf shot dollies back behind the stance, along its facing. The shelf stand cannot move away
// from the rack (the table and the walks are in the way), so the camera eases SHELF_DOLLY metres back over the
// table edge, eye above the top, to fit the whole rack from plinth to crown.
const SHELF_DOLLY = 0.6;
/**
 * How far the camera eases back along its facing.
 *
 * `shot` is the current camera shot. Returns SHELF_DOLLY for the shelf shot
 * and 0 for every other shot. Does not move the camera. Only the shelf shot
 * dollies, because the shelf stand cannot step away from the rack.
 */
function backFor(shot: Shot): number {
  return shot === "shelf" ? SHELF_DOLLY : 0;
}

/**
 * Camera pitch for a shot, in radians. Positive looks down.
 *
 * `shot` is the current camera shot. Returns the pitch that shot uses. Does
 * not change the camera. Each shot has its own pitch so the gable, the rack,
 * the valley, or the page stays in frame.
 */
function pitchFor(shot: Shot): number {
  if (shot === "table") {
    return 0.9;
  }

  if (shot === "establish") {
    return -0.22; // wide night plate, looking up so the gable and moon sit in frame
  }

  if (shot === "gate") {
    return -0.14; // at the foot of the steps, the door and the gable both in frame
  }

  if (shot === "stand") {
    return STAND_PITCH;
  }

  if (shot === "shelf") {
    return 0; // level: the taller rack is centred on the eye
  }

  if (shot === "window") {
    return 0.07; // horizon near the middle, so the valley reads as a picture
  }

  if (shot === "page") {
    return PAGE_PITCH;
  }

  if (shot === "overhead") {
    return 1.52;
  }

  return 0.05;
}

/**
 * Eye height in metres for a shot.
 *
 * `shot` is the current camera shot. Returns the eye height that shot uses.
 * Does not move the camera. The page and overhead shots stay under the
 * lintel. The shelf eye sits at the middle of the rack.
 */
function eyeFor(shot: Shot): number {
  if (shot === "establish") {
    return 2.45;
  }

  if (shot === "gate") {
    return 1.68;
  }

  if (shot === "stand") {
    return STAND_EYE;
  }

  if (shot === "table") {
    return 2.02;
  }

  if (shot === "window") {
    return 1.64;
  }

  if (shot === "shelf") {
    return 1.42; // Eye at the middle of the rack (0 to 2.78).
  }

  if (shot === "page") {
    return PAGE_EYE_M;
  }

  if (shot === "overhead") {
    return 2.55;
  }

  return EYE;
}

/**
 * Vertical field of view in degrees for a shot.
 *
 * `shot` is the current camera shot. Returns the lens that shot uses. Does
 * not change the camera. The shelf lens is wide so the whole rack stays in
 * frame with the shelf dolly.
 */
function fovFor(shot: Shot): number {
  if (shot === "establish") {
    return 78;
  }

  if (shot === "gate") {
    return 60;
  }

  if (shot === "stand") {
    return STAND_FOV;
  }

  if (shot === "table") {
    return 50;
  }

  if (shot === "window") {
    return 66;
  }

  if (shot === "shelf") {
    return 82; // With the shelf dolly, the whole rack from plinth to crown stays in frame.
  }

  if (shot === "page") {
    return PAGE_FOV;
  }

  if (shot === "overhead") {
    return 76;
  }

  return 68;
}

/**
 * Gathers meshes already in the scene into the handmade room, and sends later
 * meshes there too.
 *
 * `scene` is the hall scene. Returns the group named handmade-room. The built
 * exterior, the saved shell, the visitor, and the lights stay on the scene so
 * the shell can be shown without the old room. Replaces `scene.add` so later
 * meshes land in that group unless they are named as yard, cabin, visitor,
 * terrain, or a light.
 */
function gatherHandmadeRoom(scene: Scene): Group {
  const room = new Group();
  room.name = "handmade-room";
  const addToScene = scene.add.bind(scene);
  for (const child of [...scene.children]) {
    // The built cabin and the lights stay on the scene so the night sky can
    // stay visible when the handmade room is hidden.
    if (child.name === "built-cabin" || child.type.endsWith("Light")) {
      continue;
    }
    room.attach(child);
  }
  addToScene(room);
  scene.add = ((...objects: Object3D[]) => {
    for (const object of objects) {
      if (
        object.name === "saved-yard" ||
        object.name === "built-cabin" ||
        object.name === "handmade-room" ||
        object.name === "visitor" ||
        object.name === "builder-terrain" ||
        object.type.endsWith("Light")
      ) {
        addToScene(object);
      } else {
        room.add(object);
      }
    }
    return scene;
  }) as Scene["add"];
  return room;
}

/**
 * Builds the hall in the stage canvas and returns the handle the desk uses to
 * drive it.
 *
 * `stage` holds the hall canvas. `hooks` receives scroll, coin, sip, raven,
 * view, frame, step, cricket, read, seal, caret, and door events. Returns the
 * hall handle. Throws when the canvas is missing. Builds the room, attaches
 * the saved yard, starts the render loop, and listens for pointer and wheel
 * input.
 */
export function mountHall(stage: HTMLElement, hooks: HallHooks): HallApi {
  const found = stage.querySelector<HTMLCanvasElement>("#hall-view");
  if (!found) {
    throw new Error("Missing hall view.");
  }

  const canvas: HTMLCanvasElement = found;
  const wave = document.getElementById("hall-turbulence");

  const tip = document.createElement("p");
  tip.className = "scroll-tip";
  tip.hidden = true;
  stage.append(tip);

  const woodTex = pixelTexture(32, 32, (ctx, w, h) => {
    ctx.fillStyle = "#6b4423";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? "#4a2e16" : "#8a5a32";
      ctx.fillRect(0, y, w, 2);
    }
  });
  // Coin face: pixel gold disc with a darker raised rim ring, a bright highlight and a small rune in the middle.
  const goldTex = pixelTexture(16, 16, (ctx, w, h) => {
    ctx.fillStyle = "#9a6c1c";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const r = Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2);
        ctx.fillStyle = r > 7 ? "#9a6c1c" : r > 6 ? "#c8902c" : r > 5 ? "#f4cc62" : "#e2ae44";
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.fillStyle = "#fff0b8";
    ctx.fillRect(4, 4, 3, 1);
    ctx.fillRect(4, 5, 1, 2);
    ctx.fillStyle = "#8a5e16";
    ctx.fillRect(7, 5, 2, 6); // rune stave
    ctx.fillRect(9, 5, 1, 2);
    ctx.fillRect(6, 8, 1, 2);
  });
  const pageTex = pixelTexture(32, 32, (ctx, w, h) => {
    ctx.fillStyle = "#c6a15a";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#a07838";
    ctx.fillRect(4, 18, 10, 6);
    ctx.fillRect(20, 6, 8, 5);
    ctx.fillStyle = "#e0c27a";
    ctx.fillRect(2, 2, 6, 4);
    ctx.fillStyle = "#8a6230";
    for (let y = 6; y < h; y += 7) {
      ctx.fillRect(3, y, w - 6, 1);
    }
  });

  const wood = lambert(0xffffff, woodTex);
  const woodDark = lambert(0x6a4324, woodTex);
  // Wall stone: warm pixel fieldstone tile, shown with crisp texels up close (nearest magnification).
  // Tuning: WALL_TILE_W/H = metres covered by one tile (smaller = smaller stones); WALL_TINT multiplies the texture.
  const WALL_TILE_W = 2.8; // Metres across one stone tile, so the rubble reads as large stones.
  const WALL_TILE_H = 1.4;
  const WALL_TINT = 0xb6bcc6; // Cool grey multiplier. The stones stay neutral; only the firelight warms them.
  const wallStoneTex = new TextureLoader().load(wallStoneUrl);
  wallStoneTex.colorSpace = SRGBColorSpace;
  wallStoneTex.wrapS = RepeatWrapping;
  wallStoneTex.wrapT = RepeatWrapping;
  wallStoneTex.magFilter = NearestFilter;
  wallStoneTex.minFilter = LinearMipmapLinearFilter;
  wallStoneTex.generateMipmaps = true;
  const wallStone = lambert(WALL_TINT, wallStoneTex);
  // The fire wall's stone has warmer, lighter mortar, as if baked by the hearth.
  const wallStoneWarmTex = new TextureLoader().load(wallStoneWarmUrl);
  wallStoneWarmTex.colorSpace = SRGBColorSpace;
  wallStoneWarmTex.wrapS = RepeatWrapping;
  wallStoneWarmTex.wrapT = RepeatWrapping;
  wallStoneWarmTex.magFilter = NearestFilter;
  wallStoneWarmTex.minFilter = LinearMipmapLinearFilter;
  wallStoneWarmTex.generateMipmaps = true;
  const wallStoneWarm = lambert(WALL_TINT, wallStoneWarmTex);
  // Floor planks: seamless tile rebuilt from art/hall/wooden-floor.png (its perspective strips rectified into flat planks).
  // Tuning: FLOOR_TILE_W/H = metres covered by one tile (4 planks across H); FLOOR_TINT multiplies the texture.
  const FLOOR_TILE_W = 2.0; // Metres across one floor tile, for longer planks.
  const FLOOR_TILE_H = 0.8;
  const FLOOR_TINT = 0xe0bc98; // Warm multiplier on the darker planks, so the lit floor reads brown.
  const floorTex = new TextureLoader().load(floorPlankUrl);
  floorTex.colorSpace = SRGBColorSpace;
  floorTex.wrapS = RepeatWrapping;
  floorTex.wrapT = RepeatWrapping;
  floorTex.magFilter = LinearFilter;
  floorTex.minFilter = LinearMipmapLinearFilter;
  floorTex.generateMipmaps = true;
  // Planks run toward the camera (along z). The tile is turned 90 degrees and the floor
  // UVs swap the tile spans (see the floor box below).
  floorTex.rotation = Math.PI / 2;
  const floorMat = lambert(FLOOR_TINT, floorTex);
  // Ceiling boards and beam grain: tiles rebuilt from art/hall/wooden-ceiling-beams (side-on beam art, brightened, seamless).
  // Tuning: CEILING_TILE_W/H and BEAM_TILE_W/H = metres per tile; CEILING_TINT and BEAM_TINT multiply the textures.
  const CEILING_TILE_W = 1.6;
  const CEILING_TILE_H = 0.8;
  const CEILING_TINT = 0x282e24; // Dark olive so the ceiling recedes into shadow, and the boards between the beams stay near-black.
  const BEAM_TILE_W = 1.1;
  const BEAM_TILE_H = 0.16;
// One honey-boards tile on furniture (3 boards of 15 cm). Larger = chunkier boards.
const FURNITURE_TILE_W = 0.9;
const FURNITURE_TILE_H = 0.45;
  const BEAM_TINT = 0x5a5a44; // Olive-umber. Darker than the furniture, a step lighter than the ceiling boards, warm in the firelight.
// Ceiling beams: chunky hand-hewn square timbers, top faces flush with the ceiling slab underside (y 3.09).
// BEAM_WIDTH/HEIGHT in metres; each beam gets a small seeded jitter (size ±1.5 cm, x ±2 cm, yaw/roll ±0.5°, tint ±6%).
// Keep BEAM_COUNT even: an odd count puts a beam straight above the default (stand) view's centre line.
const BEAM_WIDTH = 0.36; // Bold timbers. Height cannot grow: the undersides clear the shelf crown by about a centimetre.
const BEAM_HEIGHT = 0.32;
const BEAM_CHAMFER = 0.035; // bevel on the long edges; chamfer faces are shaded darker (BEAM_EDGE_SHADE)
const BEAM_EDGE_SHADE = 0.68;
// Firelit undersides. The beams' bottom face and lower chamfers use warmer r, g, b multipliers.
const BEAM_UNDER_WARM: [number, number, number] = [1.22, 1.06, 0.84];
const BEAM_EDGE_LIGHT = 1.1; // The two lower chamfers are lit edges instead of shaded.
const BEAM_COUNT = 4;
// >>> Alternative: set ROUND_LOGS = true for large round logs (slightly tapered cylinders, grain wrapped round them). <<<
const ROUND_LOGS = false;
const LOG_RADIUS = 0.17;
// A wall plate along the top of every wall (WALL_PLATE_SIZE square, sunk 2 cm into the wall)
// and cross beams running along x at CROSS_BEAM_Z.
const WALL_PLATE_SIZE = 0.3;
const CROSS_BEAM_Z: number[] = [-0.5, 2.4]; // splits the ceiling into ~3 m bays between the end-wall plates
  /**
   * Loads a tiling texture with mipmaps and linear filtering.
   *
   * `url` is the image to load. Returns the texture, set to repeat in sRGB.
   * Starts the load. The image may still be empty when this returns.
   */
  function repeatTexture(url: string): Texture {
    const texture = new TextureLoader().load(url);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    return texture;
  }
  const ceilingTex = repeatTexture(ceilingBoardsUrl);
  const beamTex = repeatTexture(beamGrainUrl);
  const honeyTex = repeatTexture(honeyBoardsUrl); // furniture boards; tiled by FURNITURE_TILE_W/H
  const ceilingMat = lambert(CEILING_TINT, ceilingTex);
  const beamMat = new MeshLambertMaterial({
  color: BEAM_TINT,
  map: beamTex,
  vertexColors: true, // per-beam tint jitter + darker chamfers
  flatShading: !ROUND_LOGS,
});
  const gold = lambert(0xffffff, goldTex);
  const waxMat = lambert(0x9d1c2b);
  const ravenMat = lambert(0x1c1e22);
  const foamMat = lambert(0xf4f1ea);


  const scene = new Scene();
  // Indoor fog matches main: a short dark falloff so the far corners and ceiling stay moody.
  // On the porch it eases out to a long pale haze so the valley can recede. See the render loop.
  const indoorFog = new Color(0x1c2622);
  const outdoorFog = new Color(0x6a8aaa);
  scene.background = indoorFog.clone();
  scene.fog = new Fog(indoorFog.getHex(), 8, 18);
  // Warm, cozy light: amber ambient and a warm ground bounce, moonlight from the window, and the fire as the focal
  // glow plus a low "spill" light that carries its amber across the room. Tuning: FIRE_INTENSITY, FIRE_SPILL.
  // Ambient and hemisphere fill stay low so corners fall into shadow and the fire, antler ring, lantern and candles
  // make pools of light, with a strong fire so the room stays warm. Tuning: AMBIENT_LIGHT,
  // HEMI_LIGHT (fill), FIRE_INTENSITY, FIRE_SPILL, VIGNETTE.
  // Walls away from the fire fall off (less fill, a spill that decays faster, a weaker
  // moon), while those same lights make strong amber pools. Fill colours are warm so
  // the dim corners read brown-amber. Tuning: AMBIENT_LIGHT/_COLOR, HEMI_LIGHT/_SKY, FIRE_SPILL_DECAY,
  // MOON_LIGHT, and the per-light constants (LANTERN_LIGHT, FRONT_SCONCE_LIGHT, CHANDELIER_LIGHT, SHELF_CANDLE_LIGHT).
  // The hearth, its light, and its flames come from makeCabinFire.
  const FIRE_SPILL = 4.2;
  const FIRE_SPILL_DECAY = 1.9;
  const FIRE_SPILL_RANGE = 7;
  const AMBIENT_LIGHT = 0.3;
  const AMBIENT_COLOR = 0x7c6858;
  const HEMI_LIGHT = 1.6;
  const HEMI_SKY = 0xb09c88;
  const HEMI_GROUND = 0x2a1e16;
  const MOON_LIGHT = 0.35;
  scene.add(new AmbientLight(AMBIENT_COLOR, AMBIENT_LIGHT));
  scene.add(new HemisphereLight(HEMI_SKY, HEMI_GROUND, HEMI_LIGHT));
  // Cool moonlight through the window (contrast for the warm fire), plus a small cool fill just inside the window.
  // Kept low: it reaches every +x face in the room (e.g. the hood side), so the window glow comes from moonFill/MOON_PATCH.
  const windowLight = new DirectionalLight(0x9db2d8, MOON_LIGHT);
  windowLight.position.set(ROOM.east + 2.77, 4.5, WINDOW_Z + 0.4);
  scene.add(windowLight);
  const moonFill = new PointLight(0x7f9fe0, 1.5, 4.2, 1.6);
  moonFill.position.set(ROOM.east - 0.53, 1.7, WINDOW_Z - 0.05);
  scene.add(moonFill);
  // Moonlight patch on the floor below the window: two panes and the mullion gap, soft edges, faint additive blue.
  // Tuning: MOON_PATCH (opacity), size/position below.
  const MOON_PATCH = 0.2;
  {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.filter = "blur(5px)";
      ctx.fillStyle = `rgba(150,185,255,${MOON_PATCH})`;
      ctx.fillRect(14, 14, 100, 46);
      ctx.fillRect(14, 68, 100, 46);
    }
    const patchTex = new CanvasTexture(canvas);
    patchTex.colorSpace = SRGBColorSpace;
    const patch = new Mesh(
      new PlaneGeometry(1.7, 2.2),
      new MeshBasicMaterial({ map: patchTex, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, fog: false }),
    );
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(ROOM.east - 1.15, 0.028, WINDOW_Z);
    scene.add(patch);
  }
  // Soft amber rather than deep orange: near-fire wood reads brown, the room stays warm. Tuning: SPILL_COLOR.
  const SPILL_COLOR = 0xffc488;
  // Soft additive amber glow just under the ceiling boards in front of the chimney.
  // The beams hang below it, so only the planks between them pick up the warm light near the
  // fire. Tuning: CEILING_FIRE_GLOW (opacity, 0 = off), CEILING_FIRE_GLOW_SIZE (x, z metres).
  const CEILING_FIRE_GLOW = 0.38;
  const CEILING_FIRE_GLOW_SIZE = { x: 4.4, z: 2.8 };
  if (CEILING_FIRE_GLOW > 0) {
    const ceilGlow = new Mesh(
      new PlaneGeometry(CEILING_FIRE_GLOW_SIZE.x, CEILING_FIRE_GLOW_SIZE.z),
      new MeshBasicMaterial({
        map: radialTexture([
          [0, "rgba(255,150,70,1)"],
          [0.5, "rgba(255,140,60,0.45)"],
          [1, "rgba(255,130,50,0)"],
        ]),
        transparent: true,
        opacity: CEILING_FIRE_GLOW,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    ceilGlow.rotation.x = Math.PI / 2; // faces down into the room
    ceilGlow.position.set(0.05, 3.085, ROOM.back + 1.7);
    scene.add(ceilGlow);
  }
  // Warm bounce beside the chimney hood: its tapered side faces get no direct firelight and read as black slabs
  // from the window end of the room. Short range so it doesn't re-orange the cabinets. Tuning: HOOD_BOUNCE.
  const HOOD_BOUNCE = 3.0;
  for (const side of [-1, 1]) {
    const bounce = new PointLight(0xffa862, HOOD_BOUNCE, 2.0, 1.6);
    bounce.position.set(0.05 + side * 1.75, 1.6, ROOM.back + 0.9); // Beside the hood, forward of the wall.
    scene.add(bounce);
  }
  // Warm wash on the back wall either side of the hood, so that stone stays amber instead of falling
  // to dark brown. Close to the wall with a short range so it lifts the stone, not the room.
  // Tuning: BACK_WALL_WASH (intensity), the x/y/z below.
  const BACK_WALL_WASH = 0.6; // Dim on purpose. A strong wash lifts the back wall brighter than the firelit stone should be.
  for (const side of [-1, 1]) {
    const wash = new PointLight(0xff9c50, BACK_WALL_WASH, 2.6, 1.4); // Warm orange, so the wash is not a pale amber.
    wash.position.set(0.05 + side * 2.2, 2.0, ROOM.back + 0.55);
    scene.add(wash);
  }
  const fireSpill = new PointLight(SPILL_COLOR, FIRE_SPILL, FIRE_SPILL_RANGE, FIRE_SPILL_DECAY);
  fireSpill.position.set(0.05, 1.5, ROOM.back + 1.9);
  scene.add(fireSpill);
  // Warm bounce on the left floor. Firelight should carry across to the scroll rack; without it the boards
  // left of the table go near black. Low, in front of the rack, short range so the chair and table do not flare.
  // Tuning: LEFT_BOUNCE (intensity), LEFT_BOUNCE_POS.
  const LEFT_BOUNCE = 2.4;
  const LEFT_BOUNCE_POS = { x: ROOM.west + 1.15, y: 0.9, z: 0.3 };
  const leftBounce = new PointLight(0xffa860, LEFT_BOUNCE, 3.2, 1.4);
  leftBounce.position.set(LEFT_BOUNCE_POS.x, LEFT_BOUNCE_POS.y, LEFT_BOUNCE_POS.z);
  scene.add(leftBounce);
  // Matching warm bounce on the right floor under the window, so that side stays warm
  // and bright. Slightly rosier than the left bounce so the boards gain red, not only orange.
  // Tuning: RIGHT_BOUNCE (intensity), RIGHT_BOUNCE_POS.
  const RIGHT_BOUNCE = 2.6;
  const RIGHT_BOUNCE_POS = { x: ROOM.east - 1.1, y: 0.7, z: WINDOW_Z + 0.8 };
  const rightBounce = new PointLight(0xffb48a, RIGHT_BOUNCE, 3.0, 1.4);
  rightBounce.position.set(RIGHT_BOUNCE_POS.x, RIGHT_BOUNCE_POS.y, RIGHT_BOUNCE_POS.z);
  scene.add(rightBounce);

  const floorGeometry = new BoxGeometry(ROOM_W + 0.76, 0.24, ROOM_D + 1.17);
  worldUvs(floorGeometry, ROOM_W + 0.76, 0.24, ROOM_D + 1.17, FLOOR_TILE_H, FLOOR_TILE_W); // Spans swapped so the turned plank tile runs along z.
  const floor = new Mesh(floorGeometry, floorMat);
  floor.position.set(ROOM_CX, -0.12, ROOM_CZ);
  floor.userData.kind = "floor";
  scene.add(floor);

  // Scale each box face's 0..1 UVs by its size so the stone tile keeps one size in metres on every wall.
  /**
   * Scales each box face's UVs by its size so a tile keeps one size in metres.
   *
   * `geometry` is the box whose UVs are rewritten. `w`, `h`, and `d` are the
   * box size in metres. `tileW` and `tileH` are the tile size and default to
   * the wall tile. Returns nothing. Writes the UV attribute on `geometry`.
   */
  function worldUvs(
    geometry: BoxGeometry,
    w: number,
    h: number,
    d: number,
    tileW = WALL_TILE_W,
    tileH = WALL_TILE_H,
  ): void {
    const uv = geometry.getAttribute("uv");
    // BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 vertices each).
    const spans: Array<[number, number]> = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let face = 0; face < 6; face += 1) {
      const [spanU, spanV] = spans[face];
      for (let i = face * 4; i < face * 4 + 4; i += 1) {
        uv.setXY(i, (uv.getX(i) * spanU) / tileW, (uv.getY(i) * spanV) / tileH);
      }
    }
    uv.needsUpdate = true;
  }

  /**
   * Adds an axis-aligned box to the scene.
   *
   * `x`, `y`, and `z` are the centre. `w`, `h`, and `d` are the size.
   * `material` defaults to the wall stone. Returns nothing. Stone and ceiling
   * materials get world-scaled UVs. Ceiling pieces are marked as the lid.
   * Adds the mesh to the scene.
   */
  function wall(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: MeshLambertMaterial = wallStone,
  ): void {
    const geometry = new BoxGeometry(w, h, d);
    if (material === wallStone || material === wallStoneWarm) {
      worldUvs(geometry, w, h, d);
    } else if (material === ceilingMat) {
      worldUvs(geometry, w, h, d, CEILING_TILE_W, CEILING_TILE_H);
    }
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    if (material === ceilingMat) {
      mesh.userData.lid = true;
    }
    scene.add(mesh);
  }

  wall(ROOM.west - 0.14, 1.65, ROOM_CZ, 0.28, 3.3, ROOM_D + 0.37);
  wall(ROOM_CX, 3.2, ROOM_CZ, ROOM_W + 0.26, 0.22, ROOM_D + 0.37, ceilingMat);
  // Front wall with a hole for the oak door (gate greeting looks in from outside).
  {
    const fz = ROOM.front + 0.12;
    const holeW = 1.18;
    const holeTop = 2.2;
    const left = ROOM.west - 0.13;
    const right = ROOM.east + 0.13;
    const holeL = FRONT_DOOR_X - holeW / 2;
    const holeR = FRONT_DOOR_X + holeW / 2;
    const seam = 0.04;
    const leftW = holeL - left + seam;
    const rightW = right - holeR + seam;
    wall((left + holeL) / 2 + seam / 2, 1.65, fz, leftW, 3.3, 0.24);
    wall((holeR + right) / 2 - seam / 2, 1.65, fz, rightW, 3.3, 0.24);
    wall(FRONT_DOOR_X, (holeTop + 3.3) / 2, fz, holeW + seam * 2, 3.3 - holeTop, 0.24);
  }
  // Back wall: either side of the chimney breast (x -0.75..0.85), plus the strip above the firebox.
  wall((ROOM.west - 0.04 - 0.75) / 2, 1.65, ROOM.back - 0.12, -0.75 - (ROOM.west - 0.04), 3.3, 0.24, wallStoneWarm);
  wall((0.85 + ROOM.east + 0.02) / 2, 1.65, ROOM.back - 0.12, ROOM.east + 0.02 - 0.85, 3.3, 0.24, wallStoneWarm);
  wall(0.05, 2.55, ROOM.back - 0.12, 1.7, 1.5, 0.24, wallStoneWarm);
  // East wall opening for the glass doors: from the floor to just under the lintel, about as wide as the old
  // window, centred on WINDOW_Z. The timber frame lines the hole. Tuning: DOOR_OPEN_W, DOOR_JAMB, DOOR_HEAD.
  const REVEAL_FACE_X = ROOM.east;
  const REVEAL_Z0 = WINDOW_Z - DOOR_OPEN_W / 2 - DOOR_JAMB;
  const REVEAL_Z1 = WINDOW_Z + DOOR_OPEN_W / 2 + DOOR_JAMB;
  const REVEAL_TOP = 2.79; // underside of the wall plate
  const DOOR_HOLE_TOP = DOOR_HEAD + 0.02;
  {
    const ex = ROOM.east + 0.12;
    const zb = ROOM.back - 0.24;
    const zf = ROOM.front + 0.24;
    const y1 = 3.35;
    wall(ex, (DOOR_HOLE_TOP + y1) / 2, ROOM_CZ, 0.24, y1 - DOOR_HOLE_TOP, ROOM_D + 0.17);
    wall(ex, DOOR_HOLE_TOP / 2, (zb + REVEAL_Z0) / 2, 0.24, DOOR_HOLE_TOP, REVEAL_Z0 - zb);
    wall(ex, DOOR_HOLE_TOP / 2, (REVEAL_Z1 + zf) / 2, 0.24, DOOR_HOLE_TOP, zf - REVEAL_Z1);
  }
  // The window sits under a hood of shadow: a soft dark gradient across the top of the
  // reveal (wall plate down over the soffit and lintel). It faces the room only, so the spot inside the reveal
  // never sees it. A worn lit edge runs along the wall plate's lower front above the window.
  // Tuning: WINDOW_HOOD_SHADOW (0 = off), WINDOW_HOOD_H (m down from the wall plate), WINDOW_PLATE_LIGHT_TINT.
  const WINDOW_HOOD_SHADOW = 0.9;
  const WINDOW_HOOD_H = 0.75;
  const WINDOW_PLATE_LIGHT_TINT = 0xc8a478;
  if (WINDOW_HOOD_SHADOW > 0) {
    const hoodTex = pixelTexture(4, 32, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(12,6,2,1)");
      g.addColorStop(0.55, "rgba(12,6,2,0.55)");
      g.addColorStop(1, "rgba(12,6,2,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    const hood = new Mesh(
      new PlaneGeometry(REVEAL_Z1 - REVEAL_Z0 + 0.3, WINDOW_HOOD_H),
      new MeshBasicMaterial({ map: hoodTex, transparent: true, opacity: WINDOW_HOOD_SHADOW, depthWrite: false }),
    );
    hood.rotation.y = -Math.PI / 2; // faces -x, into the room
    hood.position.set(REVEAL_FACE_X - 0.006, REVEAL_TOP - WINDOW_HOOD_H / 2, (REVEAL_Z0 + REVEAL_Z1) / 2);
    scene.add(hood);
  }
  {
    const len = REVEAL_Z1 - REVEAL_Z0 + 0.8;
    const geometry = new BoxGeometry(0.02, 0.025, len);
    worldUvs(geometry, 0.02, 0.025, len, FURNITURE_TILE_W, FURNITURE_TILE_H);
    const edge = new Mesh(geometry, lambert(WINDOW_PLATE_LIGHT_TINT, honeyTex));
    edge.position.set(ROOM.east - 0.29, REVEAL_TOP + 0.012, (REVEAL_Z0 + REVEAL_Z1) / 2);
    scene.add(edge);
  }

  // Stone weathering: smoke-darkened stone under the ceiling and a darker, damp footing along the floor, as soft
  // gradient overlays just off each wall's inner face (they sit behind the hood, shelf and window casing).
  // Tuning: WALL_SOOT / WALL_FOOT (opacity, 0 = off), WALL_SOOT_H / WALL_FOOT_H (band heights in metres).
  const WALL_SOOT = 0.7; // Strength of the smoke-darkened band under the ceiling. The colour below is warm, not grey.
  const WALL_FOOT = 0.35;
  const WALL_SOOT_H = 0.75;
  const WALL_FOOT_H = 0.4;
  {
    /**
     * A short gradient, solid at the ceiling or at the floor and clear at the other end.
     */
    const bandTex = (fromTop: boolean): CanvasTexture =>
      pixelTexture(4, 32, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(fromTop ? 0 : 1, "rgba(26,16,8,1)"); // Warm soot, less grey.
        g.addColorStop(fromTop ? 1 : 0, "rgba(26,16,8,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
    const sootMat = new MeshBasicMaterial({ map: bandTex(true), transparent: true, opacity: WALL_SOOT, depthWrite: false });
    const footMat = new MeshBasicMaterial({ map: bandTex(false), transparent: true, opacity: WALL_FOOT, depthWrite: false });
    const CEIL = 3.09;
    // [centre x, centre z, length, yaw so the plane faces into the room]
    const faces: Array<[number, number, number, number]> = [
      [ROOM.west + 0.006, ROOM_CZ, ROOM_D, Math.PI / 2], // west (shelf) wall
      [ROOM.east - 0.006, ROOM_CZ, ROOM_D, -Math.PI / 2], // east (window) wall
      [ROOM_CX, ROOM.back + 0.006, ROOM_W, 0], // back (fireplace) wall
      [ROOM_CX, ROOM.front - 0.006, ROOM_W, Math.PI], // front wall
    ];
    for (const [x, z, length, yaw] of faces) {
      if (WALL_SOOT > 0) {
        const soot = new Mesh(new PlaneGeometry(length, WALL_SOOT_H), sootMat);
        soot.position.set(x, CEIL - WALL_SOOT_H / 2, z);
        soot.rotation.y = yaw;
        scene.add(soot);
      }
      if (WALL_FOOT > 0) {
        const foot = new Mesh(new PlaneGeometry(length, WALL_FOOT_H), footMat);
        foot.position.set(x, WALL_FOOT_H / 2, z);
        foot.rotation.y = yaw;
        scene.add(foot);
      }
    }
  }

  const glassDoors = makeGlassDoors();
  const windowRoot = glassDoors.root;
  windowRoot.userData.kind = "window";
  // Square to the wall, on the inner face. Local +x is outward. The frame fills the wall thickness and stands a
  // little proud into the room. Click target for the doors (same kind as the old window).
  windowRoot.position.set(ROOM.east, 0, WINDOW_Z);
  scene.add(windowRoot);
  // Porch, hills, river, moon. The painted planes that used to sit just outside the window are gone.
  const { waterMaps, lanternAt, frontLanterns, sconceLights, smoke, pines } = buildOutside(scene);
  const handmadeRoom = gatherHandmadeRoom(scene);
  const yardReady = attachSavedYard(scene);

  const iron = lambert(0x2a2624);
  const hearthStone = hearthStoneMaterial();
  // The same hearth the builder places. The group origin is the hearth centre, so the room shifts it onto the north wall. The light stays on the scene, as it did before the room was gathered.
  const cabinFire = makeCabinFire(woodDark);
  cabinFire.root.position.set(CABIN_FIRE_X, 0, CABIN_FIRE_Z);
  scene.add(cabinFire.root);
  cabinFire.root.updateMatrixWorld(true);
  scene.attach(cabinFire.light);
  const fireLight = cabinFire.light;
  const flames = cabinFire.flames;
  const emberMat = cabinFire.emberMaterial;

  // Wall decor: a village lantern beside the window and two framed pictures either side of the hood.
  // The pictures are cutouts from art/hall. Tuning: LANTERN, PICTURES, LANTERN_LIGHT.
  /**
   * A picture texture kept sharp enough for an alpha-tested cutout.
   *
   * `url` is the picture to load. Returns the texture in sRGB with mipmaps
   * and linear filtering. Starts the load. The image may still be empty when
   * this returns.
   */
  function cutoutTexture(url: string): Texture {
    const texture = new TextureLoader().load(url);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    return texture;
  }
  // The village lantern beside the patio doors. The same lantern is used outside.
  const LANTERN = { z: ROOM.back + 0.3, y: 1.86 };
  const wallLanterns: PointLight[] = [];
  const hearthLantern = makeWallLantern();
  hearthLantern.root.position.set(ROOM.east - WALL_LANTERN_W / 2, LANTERN.y, LANTERN.z);
  scene.add(hearthLantern.root);
  wallLanterns.push(hearthLantern.light);
  wallLanterns.push(...sconceLights);
  const PICTURES = [
    { url: pictureAUrl, x: -2.3, w: 81, h: 109 },
    { url: pictureBUrl, x: 2.4, w: 78, h: 109 },
  ];
  for (const picture of PICTURES) {
    const height = 0.8;
    const width = (height * picture.w) / picture.h;
    const frame = new Mesh(
      new PlaneGeometry(width, height),
      new MeshLambertMaterial({ map: cutoutTexture(picture.url), alphaTest: 0.5 }),
    );
    frame.position.set(picture.x, 1.86, ROOM.back + 0.01);
    scene.add(frame);
  }

  const candleFlameTex = new TextureLoader().load(fireSpriteUrl);
  candleFlameTex.colorSpace = SRGBColorSpace;
  candleFlameTex.minFilter = LinearMipmapLinearFilter;
  candleFlameTex.magFilter = LinearFilter;
  const flameMat = new MeshBasicMaterial({
    map: candleFlameTex,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    fog: false,
  });

  // Mantel dressing: two candles with small additive flames that flicker with the fire, and clay jars.
  // Tuning: MANTEL_ITEMS (x positions), colours below.
  const MANTEL_ITEMS = { candles: [-1.3, 1.4], jars: [-0.98, 1.08] };
  const mantelTop = MANTEL_Y + 0.14;
  const mantelZ = BREAST_FRONT_Z - 0.05;
  const waxCandle = lambert(0xb4a68a, undefined, 0x0e0804); // muted wax: the firelight alone made the candles glow white
  const candleFlames: Mesh[] = [];
  for (const [i, x] of MANTEL_ITEMS.candles.entries()) {
    const tall = i === 0 ? 0.2 : 0.15;
    const holder = new Mesh(new CylinderGeometry(0.05, 0.06, 0.025, 8), iron);
    holder.position.set(x, mantelTop + 0.0125, mantelZ);
    scene.add(holder);
    const candle = new Mesh(new CylinderGeometry(0.026, 0.028, tall, 8), waxCandle);
    candle.position.set(x, mantelTop + 0.025 + tall / 2, mantelZ);
    scene.add(candle);
    const flameGeometry = new PlaneGeometry(0.07, 0.1);
    flameGeometry.translate(0, 0.05, 0);
    const flame = new Mesh(flameGeometry, flameMat);
    flame.position.set(x, mantelTop + 0.025 + tall, mantelZ + 0.005);
    scene.add(flame);
    candleFlames.push(flame);
  }
  const clay = [lambert(0x5a3828), lambert(0x46503a)];
  for (const [i, x] of MANTEL_ITEMS.jars.entries()) {
    const material = clay[i % clay.length] ?? iron;
    const h = i === 0 ? 0.2 : 0.15;
    const body = new Mesh(new CylinderGeometry(0.055, 0.07, h, 10), material);
    body.position.set(x, mantelTop + h / 2, mantelZ);
    scene.add(body);
    const neck = new Mesh(new CylinderGeometry(0.035, 0.05, 0.05, 10), material);
    neck.position.set(x, mantelTop + h + 0.025, mantelZ);
    scene.add(neck);
  }

  // Bedroom door on the back wall, west of the fireplace (blueprint). Visible timber leaf; never a pickable walk target.
  {
    const doorTex = pixelTexture(32, 64, (ctx, _w, h) => {
      const boards = ["#5e422c", "#6a4a32", "#563c28", "#644830"];
      for (let b = 0; b < 4; b += 1) {
        ctx.fillStyle = boards[b] ?? "#5e422c";
        ctx.fillRect(b * 8, 0, 8, h);
        ctx.fillStyle = "#24180e";
        ctx.fillRect(b * 8, 0, 1, h);
      }
    });
    const leafMat = lambert(0xb89878, doorTex);
    const frameMat = lambert(0x7a5a42, honeyTex);
    const BED_W = 0.92;
    const BED_H = 2.05;
    const bx = BEDROOM_DOOR_X;
    const bz = ROOM.back + 0.04;
    const jambL = new Mesh(new BoxGeometry(0.1, BED_H + 0.14, 0.1), frameMat);
    jambL.position.set(bx - BED_W / 2 - 0.05, (BED_H + 0.14) / 2, bz);
    scene.add(jambL);
    const jambR = new Mesh(new BoxGeometry(0.1, BED_H + 0.14, 0.1), frameMat);
    jambR.position.set(bx + BED_W / 2 + 0.05, (BED_H + 0.14) / 2, bz);
    scene.add(jambR);
    const lintel = new Mesh(new BoxGeometry(BED_W + 0.28, 0.12, 0.12), frameMat);
    lintel.position.set(bx, BED_H + 0.06, bz);
    scene.add(lintel);
    const leaf = new Mesh(new BoxGeometry(BED_W, BED_H, 0.05), leafMat);
    leaf.position.set(bx, BED_H / 2 + 0.01, bz + 0.02);
    leaf.userData.kind = "bedroom";
    scene.add(leaf);
    const knobX = bx + BED_W * 0.32;
    const knobY = 1.02;
    const knobZ = bz + 0.05;
    const plate = new Mesh(new BoxGeometry(0.1, 0.18, 0.014), iron);
    plate.position.set(knobX, knobY, knobZ);
    scene.add(plate);
    const rose = new Mesh(new CylinderGeometry(0.046, 0.046, 0.012, 12), iron);
    rose.rotation.x = Math.PI / 2;
    rose.position.set(knobX, knobY, knobZ + 0.012);
    scene.add(rose);
    const neck = new Mesh(new CylinderGeometry(0.016, 0.02, 0.02, 8), iron);
    neck.rotation.x = Math.PI / 2;
    neck.position.set(knobX, knobY, knobZ + 0.024);
    scene.add(neck);
    const knob = new Mesh(new SphereGeometry(0.042, 12, 8), iron);
    knob.scale.z = 0.8;
    knob.position.set(knobX, knobY, knobZ + 0.05);
    scene.add(knob);
    // A wooden "coming soon" board, tilted a little, hung from a nail by two ropes.
    const hang = new Group();
    hang.position.set(bx, BED_H - 0.06, bz + 0.08);
    hang.rotation.z = 0.12;
    scene.add(hang);
    const nail = new Mesh(new SphereGeometry(0.015, 6, 5), iron);
    hang.add(nail);
    const signW = 0.52;
    const signH = 0.2;
    const drop = 0.16;
    const signTex = pixelTexture(220, 72, (ctx, w, h) => {
      ctx.fillStyle = "#c4a574";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#8a6844";
      for (let y = 4; y < h; y += 8) {
        ctx.fillRect(0, y, w, 2);
      }
      ctx.strokeStyle = "#5a3a22";
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = "#1a1008";
      ctx.font = "bold 32px serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#1a1008";
      ctx.strokeText("coming soon", w / 2, h / 2 + 1);
      ctx.fillText("coming soon", w / 2, h / 2 + 1);
    });
    const board = new Mesh(new BoxGeometry(signW, signH, 0.018), lambert(0xd8c0a0, signTex));
    board.position.y = -(drop + signH / 2);
    hang.add(board);
    const ropeMat = lambert(0x8a6840);
    for (const side of [-1, 1]) {
      const corner = new Vector3(side * signW / 2, -drop, 0);
      const rope = new Mesh(new CylinderGeometry(0.004, 0.004, corner.length(), 5), ropeMat);
      rope.position.copy(corner).multiplyScalar(0.5);
      rope.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), corner.clone().normalize());
      hang.add(rope);
    }
    // Shallow bedroom volume behind the wall so the exterior silhouette has a rear wing.
    const wing = new Mesh(
      new BoxGeometry(ROOM.east - ROOM.west + 0.4, 3.1, 2.4),
      lambert(0x4a4440, wallStoneTex),
    );
    wing.position.set(ROOM_CX, 1.55, ROOM.back - 1.35);
    scene.add(wing);
  }

  // Front wall dressing (the wall behind the default view), so it isn't bare stone from the other
  // views: a planked oak door with iron strap hinges, studs, ring pull and a stone step; a round painted Viking shield
  // over crossed axes; a hanging crimson banner with a gold knot; and an iron candle sconce with a small warm light.
  // Built in a group turned to face the room: local +z points into the hall, local x = world -x.
  // Tuning: FRONT_DOOR_X (hall-frame) / FRONT_SHIELD_X / FRONT_BANNER_X / FRONT_SCONCE_X (world x), FRONT_SCONCE_LIGHT.
  const FRONT_SHIELD_X = 1.9;
  const FRONT_BANNER_X = -1.75;
  const FRONT_SCONCE_X = -2.45;
  const FRONT_SCONCE_LIGHT = 3.2;
  let frontLeaf: Group | null = null;
  let placedDoor: PlacedDoor | null = null;
  let outsideShell = false;
  let frontDoorOpen = 0;
  let frontDoorRaw = 0;
  let frontDoorGoal = 0;
  let entrySteady = false;
  let entryFade = 0;
  let introduced = false;
  const frontDoor = new Group();
  frontDoor.userData.kind = "door";
  {
    const front = frontDoor;
    front.position.set(0, 0, ROOM.front);
    front.rotation.y = Math.PI;
    scene.add(front);
    /**
     * A box on the front-wall group, which is turned so local +z points into
     * the hall.
     *
     * `w`, `h`, and `d` are the size. `x`, `y`, and `z` are the local centre.
     * `material` is the box material. Returns the mesh. Builds the box, scales
     * its UVs to the furniture tile, and adds it to the front-wall group.
     */
    const fbox = (w: number, h: number, d: number, x: number, y: number, z: number, material: MeshLambertMaterial | MeshLambertMaterial[]): Mesh => {
      const geometry = new BoxGeometry(w, h, d);
      worldUvs(geometry, w, h, d, FURNITURE_TILE_W, FURNITURE_TILE_H);
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      front.add(mesh);
      return mesh;
    };
    // Door: five vertical oak boards with dark seams and grain, nail heads along the straps.
    const doorTex = pixelTexture(40, 80, (ctx, _w, h) => {
      const boards = ["#8a5c38", "#a07048", "#6e482c", "#94643c", "#7a5434"];
      for (let b = 0; b < 5; b += 1) {
        ctx.fillStyle = boards[b] ?? "#8a5c38";
        ctx.fillRect(b * 8, 0, 8, h);
        ctx.fillStyle = "rgba(42,24,12,0.45)";
        for (let y = 0; y < h; y += 1) {
          const grain = (y * 3 + b * 5) % 7;
          if (grain === 0 || grain === 4) {
            ctx.fillRect(b * 8 + 2 + (b % 3), y, 1, 1);
          }
        }
        if (b === 2) {
          ctx.fillStyle = "#3a2416";
          ctx.fillRect(b * 8 + 2, 28, 3, 3);
          ctx.fillStyle = "#c4a078";
          ctx.fillRect(b * 8 + 3, 29, 1, 1);
        }
        ctx.fillStyle = "rgba(255,220,170,0.2)";
        ctx.fillRect(b * 8 + 1, 0, 1, h);
        ctx.fillStyle = "#2a1a10";
        ctx.fillRect(b * 8, 0, 1, h);
      }
    });
    const doorMat = lambert(0xd8c0a8, doorTex);
    const frameMat = lambert(0x5c4030, honeyTex);
    const dx = -FRONT_DOOR_X;
    const DOOR_W = 1.06;
    const DOOR_H = 2.08;
    fbox(0.14, DOOR_H + 0.18, 0.12, dx - DOOR_W / 2 - 0.07, (DOOR_H + 0.18) / 2, 0.04, frameMat); // jambs
    fbox(0.14, DOOR_H + 0.18, 0.12, dx + DOOR_W / 2 + 0.07, (DOOR_H + 0.18) / 2, 0.04, frameMat);
    fbox(DOOR_W + 0.44, 0.18, 0.16, dx, DOOR_H + 0.09, 0.06, frameMat); // lintel
    fbox(DOOR_W + 0.3, 0.06, 0.24, dx, 0.03, 0.1, hearthStone); // stone step
    // Door leaf reads from both sides. The visitor's right is local -x. The hinge is on
    // their left, and the leaf is mirrored so the knob stays on the latch at their right.
    // A positive yaw still swings that latch outward.
    const hinge = new Group();
    hinge.position.set(dx + DOOR_W / 2, 0, 0.02);
    hinge.scale.x = -1;
    front.add(hinge);
    frontLeaf = hinge;
    /**
     * A box on the front-door leaf, in the hinge's local space.
     *
     * `w`, `h`, and `d` are the size. `x`, `y`, and `z` are the local centre.
     * `material` is the box material. Returns the mesh. Builds the box, scales
     * its UVs to the furniture tile, and adds it to the hinge.
     */
    const hbox = (w: number, h: number, d: number, x: number, y: number, z: number, material: MeshLambertMaterial): Mesh => {
      const geometry = new BoxGeometry(w, h, d);
      worldUvs(geometry, w, h, d, FURNITURE_TILE_W, FURNITURE_TILE_H);
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      hinge.add(mesh);
      return mesh;
    };
    const leaf = new Mesh(new BoxGeometry(DOOR_W, DOOR_H, 0.06), [frameMat, frameMat, frameMat, frameMat, doorMat, doorMat]);
    leaf.position.set(DOOR_W / 2, DOOR_H / 2 + 0.005, 0);
    hinge.add(leaf);
    for (const hy of [0.32, DOOR_H / 2, DOOR_H - 0.32]) {
      hbox(DOOR_W * 0.78, 0.06, 0.012, DOOR_W * 0.39, hy, 0.036, iron);
      hbox(0.05, 0.11, 0.012, DOOR_W * 0.77, hy, 0.036, iron);
      for (let k = 0; k < 5; k += 1) {
        const stud = new Mesh(new SphereGeometry(0.013, 5, 3), iron);
        stud.position.set(DOOR_W * 0.05 + k * DOOR_W * 0.17, hy, 0.044);
        hinge.add(stud);
      }
      hbox(0.04, 0.1, 0.05, -0.01, hy, 0.03, iron);
    }
    hbox(0.12, 0.18, 0.012, DOOR_W * 0.86, 1.0, 0.036, iron);
    const ring = new Mesh(new TorusGeometry(0.06, 0.01, 6, 14), iron);
    ring.position.set(DOOR_W * 0.86, 0.9, 0.05);
    hinge.add(ring);
    // Outside face is local -z. The mirrored leaf puts the latch on the visitor's right.
    const latchX = DOOR_W * 0.82;
    const knobRose = new Mesh(new CylinderGeometry(0.06, 0.06, 0.02, 8), iron);
    knobRose.rotation.x = Math.PI / 2;
    knobRose.position.set(latchX, 1.02, -0.044);
    hinge.add(knobRose);
    const knob = new Mesh(new SphereGeometry(0.05, 8, 6), iron);
    knob.position.set(latchX, 1.02, -0.07);
    hinge.add(knob);
    const winX = DOOR_W * 0.5;
    const winY = DOOR_H * 0.7;
    const winW = 0.3;
    const winH = 0.36;
    const winZ = -0.046;
    hbox(winW + 0.08, 0.045, 0.02, winX, winY + winH / 2, winZ, frameMat);
    hbox(winW + 0.08, 0.045, 0.02, winX, winY - winH / 2, winZ, frameMat);
    hbox(0.045, winH, 0.02, winX - winW / 2, winY, winZ, frameMat);
    hbox(0.045, winH, 0.02, winX + winW / 2, winY, winZ, frameMat);
    hbox(0.03, winH - 0.04, 0.016, winX, winY, winZ - 0.004, frameMat);
    hbox(winW - 0.04, 0.03, 0.016, winX, winY, winZ - 0.004, frameMat);
    const doorPane = new Mesh(
      new BoxGeometry(winW - 0.02, winH - 0.02, 0.012),
      new MeshBasicMaterial({ color: 0xffb15a, fog: false, toneMapped: false }),
    );
    doorPane.position.set(winX, winY, winZ);
    hinge.add(doorPane);

    // Shield: round linden boards painted in red/cream quarters, iron rim and boss, over two crossed axes.
    const shieldTex = pixelTexture(48, 48, (ctx, w, h) => {
      const c = w / 2;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const a = Math.atan2(y - c, x - c) + 0.35;
          const quarter = Math.floor(((a + Math.PI) / (Math.PI / 2)) % 4);
          ctx.fillStyle = quarter % 2 === 0 ? "#9a2a22" : "#d8c6a0";
          ctx.fillRect(x, y, 1, 1);
        }
      }
      ctx.fillStyle = "rgba(40,20,10,0.35)";
      for (let x = 3; x < w; x += 7) {
        ctx.fillRect(x, 0, 1, h); // board seams
      }
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      for (let k = 0; k < 40; k += 1) {
        ctx.fillRect((k * 17) % w, (k * 29) % h, 2, 1); // wear
      }
    });
    const SHIELD_R = 0.4;
    const sx = -FRONT_SHIELD_X;
    const sy = 1.62;
    const axeHandle = lambert(0x7a5434);
    for (const side of [-1, 1]) {
      const handle = fbox(0.035, 1.05, 0.035, sx, sy, 0.03, axeHandle);
      handle.rotation.z = side * 0.62;
      const head = new Mesh(new BoxGeometry(0.2, 0.16, 0.014), iron);
      head.position.set(sx + Math.sin(-side * 0.62) * -0.46 + side * 0.06, sy + Math.cos(side * 0.62) * 0.46, 0.035);
      head.rotation.z = side * 0.62;
      front.add(head);
    }
    const shield = new Mesh(new CylinderGeometry(SHIELD_R, SHIELD_R, 0.03, 28), [
      lambert(0x6a4a30),
      lambert(0xffffff, shieldTex),
      lambert(0x6a4a30),
    ]);
    shield.rotation.x = Math.PI / 2; // cap faces local +z (the room)
    shield.position.set(sx, sy, 0.08);
    front.add(shield);
    const rim = new Mesh(new TorusGeometry(SHIELD_R, 0.018, 6, 28), iron);
    rim.position.set(sx, sy, 0.096);
    front.add(rim);
    const boss = new Mesh(new SphereGeometry(0.075, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), iron);
    boss.rotation.x = Math.PI / 2;
    boss.position.set(sx, sy, 0.096);
    front.add(boss);

    // Banner: crimson cloth with a gold border and knot, swallowtail hem, hung from an iron-capped pole.
    const bannerTex = pixelTexture(32, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#7e1a1e";
      ctx.fillRect(0, 0, w, h - 10);
      for (let y = h - 10; y < h; y += 1) {
        const notch = Math.round(((y - (h - 10)) / 10) * (w / 2));
        ctx.fillRect(0, y, w / 2 - notch, 1);
        ctx.fillRect(w / 2 + notch, y, w / 2 - notch, 1);
      }
      ctx.fillStyle = "#c8962c";
      ctx.fillRect(2, 2, w - 4, 1);
      ctx.fillRect(2, 2, 1, h - 14);
      ctx.fillRect(w - 3, 2, 1, h - 14);
      // a simple interlaced knot (two offset rings and a cross) in gold pixels
      const cx = w / 2;
      const cy = 24;
      for (let a = 0; a < Math.PI * 2; a += 0.08) {
        ctx.fillRect(Math.round(cx - 3 + Math.cos(a) * 6), Math.round(cy + Math.sin(a) * 6), 1, 1);
        ctx.fillRect(Math.round(cx + 3 + Math.cos(a) * 6), Math.round(cy + Math.sin(a) * 6), 1, 1);
      }
      ctx.fillRect(cx - 1, cy - 11, 2, 22);
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      for (let x = 5; x < w; x += 6) {
        ctx.fillRect(x, 4, 1, h - 16); // cloth folds
      }
    });
    const bannerGeometry = new PlaneGeometry(0.62, 1.24, 6, 1);
    const bpos = bannerGeometry.getAttribute("position");
    for (let i = 0; i < bpos.count; i += 1) {
      bpos.setZ(i, Math.sin(bpos.getX(i) * 14) * 0.012); // gentle folds
    }
    bannerGeometry.computeVertexNormals();
    const banner = new Mesh(
      bannerGeometry,
      new MeshLambertMaterial({ map: bannerTex, alphaTest: 0.5, side: DoubleSide, flatShading: true }),
    );
    const bx = -FRONT_BANNER_X;
    banner.position.set(bx, 2.62 - 0.62, 0.06);
    front.add(banner);
    const pole = new Mesh(new CylinderGeometry(0.018, 0.018, 0.8, 6), axeHandle);
    pole.rotation.z = Math.PI / 2;
    pole.position.set(bx, 2.64, 0.07);
    front.add(pole);
    for (const side of [-1, 1]) {
      const cap = new Mesh(new SphereGeometry(0.03, 6, 4), iron);
      cap.position.set(bx + side * 0.41, 2.64, 0.07);
      front.add(cap);
      fbox(0.03, 0.03, 0.08, bx + side * 0.3, 2.64, 0.03, iron); // wall bracket
    }

    // Candle sconce: iron back plate and cup, a candle with a flickering flame (joins the mantel candles) and a light.
    const cx = -FRONT_SCONCE_X;
    const cy = 1.7;
    fbox(0.08, 0.26, 0.012, cx, cy, 0.006, iron);
    fbox(0.03, 0.03, 0.14, cx, cy - 0.08, 0.07, iron);
    const cup = new Mesh(new CylinderGeometry(0.05, 0.035, 0.03, 8), iron);
    cup.position.set(cx, cy - 0.06, 0.14);
    front.add(cup);
    const sconceCandle = new Mesh(new CylinderGeometry(0.024, 0.026, 0.13, 8), waxCandle);
    sconceCandle.position.set(cx, cy - 0.045 + 0.065, 0.14);
    front.add(sconceCandle);
    const sconceFlameGeometry = new PlaneGeometry(0.07, 0.1);
    sconceFlameGeometry.translate(0, 0.05, 0);
    const sconceFlame = new Mesh(sconceFlameGeometry, flameMat);
    sconceFlame.position.set(cx, cy - 0.045 + 0.13, 0.145);
    front.add(sconceFlame);
    candleFlames.push(sconceFlame);
    const sconceLight = new PointLight(0xffa04a, FRONT_SCONCE_LIGHT, 3.2, 1.6);
    sconceLight.position.set(cx, cy + 0.15, 0.35);
    front.add(sconceLight);
  }

  // Antler candle ring over the table: an iron hoop on three chains from a ceiling hook, four bone antlers with tines
  // curling up and out, six candles (flames join the mantel flicker) and a soft warm light on the tabletop. Hung high
  // so it sits above the deer head in the default view. Tuning: CHANDELIER_Y, CHANDELIER_R, CHANDELIER_LIGHT.
  // High, over the front of the table, so from the stand it sits at the top of the
  // frame instead of hanging over the deer and hood. Tuning: CHANDELIER_Y (ring height), CHANDELIER_Z (offset in z).
  const CHANDELIER_Y = 2.8;
  const CHANDELIER_Z = 0.75;
  const CHANDELIER_R = 0.4;
  const CHANDELIER_LIGHT = 5.0;
  {
    const ring = new Group();
    ring.position.set(tableCenter.x, CHANDELIER_Y, tableCenter.z + CHANDELIER_Z);
    scene.add(ring);
    const hoop = new Mesh(new TorusGeometry(CHANDELIER_R, 0.022, 6, 24), iron);
    hoop.rotation.x = Math.PI / 2;
    ring.add(hoop);
    const ceilingY = 3.09;
    const hook = new Mesh(new CylinderGeometry(0.04, 0.05, 0.05, 8), iron);
    hook.position.y = ceilingY - CHANDELIER_Y - 0.025;
    ring.add(hook);
    for (let k = 0; k < 3; k += 1) {
      const a = (k / 3) * Math.PI * 2 + 0.3;
      const from = new Vector3(Math.cos(a) * CHANDELIER_R, 0, Math.sin(a) * CHANDELIER_R);
      const to = new Vector3(0, ceilingY - CHANDELIER_Y - 0.05, 0);
      const len = from.distanceTo(to);
      const chain = new Mesh(new CylinderGeometry(0.006, 0.006, len, 4), iron);
      chain.position.copy(from).add(to).multiplyScalar(0.5);
      chain.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
      ring.add(chain);
    }
    const bone = lambert(0xcdb894, undefined, 0x1a140a);
    const boneTip = lambert(0xe8dcc0, undefined, 0x1a140a);
    // One antler: a beam of short segments bending up and outwards from the hoop, with two tines.
    /**
     * One tapering bone of an antler.
     *
     * `parent` is the joint this bone hangs from. `length` is the bone length.
     * `r0` and `r1` are the radii at the start and the tip. `material` is the
     * bone material. Returns the joint. The joint's end is where the next
     * segment attaches. Adds the joint to `parent`.
     */
    const addSegment = (parent: Object3D, length: number, r0: number, r1: number, material: MeshLambertMaterial): Object3D => {
      const joint = new Object3D();
      const seg = new Mesh(new CylinderGeometry(r1, r0, length, 5), material);
      seg.position.y = length / 2;
      joint.add(seg);
      const end = new Object3D();
      end.position.y = length;
      joint.add(end);
      joint.userData.end = end;
      parent.add(joint);
      return joint;
    };
    for (let k = 0; k < 4; k += 1) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const base = new Object3D();
      base.position.set(Math.cos(a) * CHANDELIER_R, 0.01, Math.sin(a) * CHANDELIER_R);
      base.rotation.y = -a; // local +x points radially outwards
      ring.add(base);
      let tip: Object3D = base;
      const bends = [-1.2, -0.95, -0.6, -0.2]; // sweep outwards first, tips curling up
      for (let i = 0; i < bends.length; i += 1) {
        const joint = addSegment(tip, 0.085, 0.024 - i * 0.004, 0.02 - i * 0.004, i === bends.length - 1 ? boneTip : bone);
        joint.rotation.z = i === 0 ? bends[i] ?? 0 : (bends[i] ?? 0) - (bends[i - 1] ?? 0);
        if (i === 1 || i === 2) {
          const tine = addSegment(joint.userData.end as Object3D, 0.09, 0.012, 0.005, boneTip);
          tine.rotation.z = 0.95 - i * 0.15; // tines point up off the outward-leaning beam
        }
        tip = joint.userData.end as Object3D;
      }
    }
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2;
      const x = Math.cos(a) * CHANDELIER_R;
      const z = Math.sin(a) * CHANDELIER_R;
      const cup = new Mesh(new CylinderGeometry(0.03, 0.022, 0.02, 8), iron);
      cup.position.set(x, 0.03, z);
      ring.add(cup);
      const tall = 0.09 + (k % 3) * 0.025;
      const candle = new Mesh(new CylinderGeometry(0.018, 0.02, tall, 8), waxCandle);
      candle.position.set(x, 0.04 + tall / 2, z);
      ring.add(candle);
      const flameGeometry = new PlaneGeometry(0.05, 0.075);
      flameGeometry.translate(0, 0.037, 0);
      const flame = new Mesh(flameGeometry, flameMat);
      flame.position.set(x, 0.04 + tall, z);
      flame.rotation.y = Math.atan2(x, z); // roughly face outwards; the default views see the front ones
      ring.add(flame);
      candleFlames.push(flame);
    }
    const ringLight = new PointLight(0xffd8a0, CHANDELIER_LIGHT, 4.5, 1.6);
    ringLight.position.y = 0.05;
    ring.add(ringLight);
  }

  // Low cabinet beside the fireplace, built in code: art/hall/wooden-cabinets-*.png are
  // perspective sprites. Against the back wall (inner face z -3.6), clear of the chimney breast (x -1.1..1.2) and the
  // hearth slab (x -1.25..1.35). Iron strap hinges and knobs. Decorative only.
  // Tuning: CABINET_X (centres), CABINET_W/H/D, CABINET_TINT, CABINET_PANEL_TINT.
  // The right-hand cabinet stays. The left one stood in front of the bedroom door, so it is gone.
  const CABINET_X = [2.4];
  const CABINET_W = 0.72;
  const CABINET_H = 0.82;
  const CABINET_D = 0.42;
  // Greyer oak than the table/chair: the saturated firelight turns brown wood orange this close to the fire.
  const CABINET_TINT = 0x7c7064;
  const CABINET_PANEL_TINT = 0x504438;
  const cabinetMat = lambert(CABINET_TINT, honeyTex);
  const cabinetPanel = lambert(CABINET_PANEL_TINT, honeyTex);
  const knobMat = iron;
  for (const cx of CABINET_X) {
    const back = ROOM.back;
    const front = back + CABINET_D;
    /**
     * A cabinet box.
     *
     * `w`, `h`, and `d` are the size. `x` is relative to this cabinet's
     * centre. `y` and `z` are world coordinates. `material` is the box
     * material. Returns nothing. Builds the box, scales its UVs, and adds it
     * to the scene.
     */
    const part = (w: number, h: number, d: number, x: number, y: number, z: number, material: MeshLambertMaterial): void => {
      const geometry = new BoxGeometry(w, h, d);
      worldUvs(geometry, w, h, d, FURNITURE_TILE_W, FURNITURE_TILE_H);
      const mesh = new Mesh(geometry, material);
      mesh.position.set(cx + x, y, z);
      scene.add(mesh);
    };
    part(CABINET_W - 0.04, 0.08, CABINET_D - 0.04, 0, 0.04, back + (CABINET_D - 0.04) / 2, cabinetPanel); // plinth
    part(CABINET_W, CABINET_H - 0.12, CABINET_D, 0, 0.08 + (CABINET_H - 0.12) / 2, back + CABINET_D / 2, cabinetMat); // carcass
    part(CABINET_W + 0.06, 0.05, CABINET_D + 0.04, 0, CABINET_H - 0.015, back + (CABINET_D + 0.04) / 2, cabinetMat); // top
    const doorW = (CABINET_W - 0.1) / 2;
    const doorH = CABINET_H - 0.26;
    for (const side of [-1, 1]) {
      const dx = side * (doorW / 2 + 0.015);
      part(doorW, doorH, 0.025, dx, 0.14 + doorH / 2, front + 0.012, cabinetPanel); // door
      part(doorW - 0.1, doorH - 0.12, 0.02, dx, 0.14 + doorH / 2, front + 0.03, cabinetMat); // raised panel
      for (const hy of [0.14 + 0.09, 0.14 + doorH - 0.09]) {
        // strap hinge from the outer edge across the door, with a pin at the edge
        part(0.13, 0.03, 0.006, dx + side * (doorW / 2 - 0.065), hy, front + 0.028, iron);
        const pin = new Mesh(new CylinderGeometry(0.009, 0.009, 0.05, 6), iron);
        pin.position.set(cx + dx + side * (doorW / 2 + 0.004), hy, front + 0.03);
        scene.add(pin);
      }
      const knob = new Mesh(new SphereGeometry(0.018, 6, 4), knobMat);
      knob.position.set(cx + side * 0.04, 0.14 + doorH / 2, front + 0.045);
      scene.add(knob);
    }
  }

  // Potted plant (art/hall/potted-plant.png) on the right-hand cabinet.
  {
    const plantTex = new TextureLoader().load(plantUrl);
    plantTex.colorSpace = SRGBColorSpace;
    plantTex.minFilter = LinearMipmapLinearFilter;
    plantTex.magFilter = LinearFilter;
    const plantH = 0.42;
    const plant = new Mesh(new PlaneGeometry((plantH * 63) / 90, plantH), new MeshLambertMaterial({ map: plantTex, alphaTest: 0.5 }));
    plant.position.set((CABINET_X[0] ?? 2.4) + 0.12, CABINET_H + 0.01 + plantH / 2, ROOM.back + CABINET_D / 2);
    scene.add(plant);
  }

  // A wooden bowl of apples sits on the right cabinet, beside the plant.
  {
    const pewter = lambert(0x8e8a84, undefined, 0x0a0806);
    // The mantel stays calm without pewter plates beside the deer. Those discs read too bright.
    // The candle and clay jar at each end stay.
    const MANTEL_PLATES: number[] = [];
    for (const x of MANTEL_PLATES) {
      const plate = new Mesh(new CylinderGeometry(0.13, 0.13, 0.016, 16), pewter);
      plate.rotation.x = Math.PI / 2 - 0.22; // stood on edge, leaning back against the hood
      plate.position.set(x, mantelTop + 0.13, mantelZ - 0.08);
      scene.add(plate);
      const boss = new Mesh(new CylinderGeometry(0.05, 0.05, 0.02, 12), lambert(0x6e6a64));
      boss.rotation.x = plate.rotation.x;
      boss.position.set(x, mantelTop + 0.13, mantelZ - 0.07);
      scene.add(boss);
    }
    const boardTop = CABINET_H + 0.01;
    const sideZ = ROOM.back + CABINET_D / 2;
    const rightX = CABINET_X[0] ?? 2.4;
    const bowlX = rightX - 0.17;
    const bowl = new Mesh(new CylinderGeometry(0.12, 0.075, 0.06, 12), woodDark);
    bowl.position.set(bowlX, boardTop + 0.03, sideZ + 0.03);
    scene.add(bowl);
    const apple = lambert(0x8e2c1c, undefined, 0x0c0402);
    for (const [ax, ay, az] of [[-0.05, 0.075, 0.02], [0.05, 0.075, -0.01], [0, 0.08, 0.06], [0.005, 0.125, 0.02]] as const) {
      const fruit = new Mesh(new SphereGeometry(0.038, 8, 6), apple);
      fruit.position.set(bowlX + ax, boardTop + ay, sideZ + 0.03 + az);
      scene.add(fruit);
    }
  }
  // Hearth dressing: a stacked pile of split logs (end grain to the room) right of the
  // firebox and an iron fire-tool stand with a poker and shovel on the left. Decorative only, on the hearth slab.
  // Tuning: LOG_STACK_X, TOOLS_X.
  const LOG_STACK_X = 1.22; // a 4-3-2-1 pyramid right of the firebox (on the left the raven stand hides it from the stand)
  const TOOLS_X = -1.3;
  {
    const hearthTop = 0.06;
    const endGrain = lambert(0xb08460);
    const logMats = [woodDark, endGrain, endGrain];
    const r = 0.065;
    const stackZ = BREAST_FRONT_Z + 0.22;
    const rows = [[-1.5, -0.5, 0.5, 1.5], [-1, 0, 1], [-0.5, 0.5], [0]];
    rows.forEach((row, level) => {
      for (const k of row) {
        const log = new Mesh(new CylinderGeometry(r * (0.9 + 0.1 * ((level + k + 2) % 2)), r, 0.42, 7), logMats);
        log.rotation.x = Math.PI / 2;
        log.rotation.y = 0.05 * k;
        log.position.set(LOG_STACK_X + k * r * 2.05, hearthTop + r + level * r * 1.75, stackZ + 0.02 * level);
        scene.add(log);
      }
    });
    const toolZ = BREAST_FRONT_Z + 0.2;
    const base = new Mesh(new CylinderGeometry(0.09, 0.1, 0.03, 8), iron);
    base.position.set(TOOLS_X, hearthTop + 0.015, toolZ);
    scene.add(base);
    const post = new Mesh(new CylinderGeometry(0.012, 0.012, 0.74, 6), iron);
    post.position.set(TOOLS_X, hearthTop + 0.37, toolZ);
    scene.add(post);
    const bar = new Mesh(new BoxGeometry(0.2, 0.02, 0.02), iron);
    bar.position.set(TOOLS_X, hearthTop + 0.7, toolZ);
    scene.add(bar);
    const knob = new Mesh(new SphereGeometry(0.025, 6, 4), iron);
    knob.position.set(TOOLS_X, hearthTop + 0.755, toolZ);
    scene.add(knob);
    for (const [dx, tool] of [[-0.085, "poker"], [0.085, "shovel"]] as const) {
      const shaft = new Mesh(new CylinderGeometry(0.008, 0.008, 0.6, 5), iron);
      shaft.position.set(TOOLS_X + dx, hearthTop + 0.38, toolZ);
      scene.add(shaft);
      const ring = new Mesh(new TorusGeometry(0.03, 0.007, 4, 8), iron);
      ring.position.set(TOOLS_X + dx, hearthTop + 0.71, toolZ);
      scene.add(ring);
      const tip =
        tool === "poker"
          ? new Mesh(new BoxGeometry(0.012, 0.06, 0.05), iron) // hook
          : new Mesh(new BoxGeometry(0.09, 0.1, 0.012), iron); // blade
      tip.position.set(TOOLS_X + dx, hearthTop + 0.08, toolZ + (tool === "poker" ? 0.02 : 0));
      scene.add(tip);
    }
  }

  // One hand-hewn beam along z, centred on the origin: an 8-sided chamfered box with no end caps (they sit in the walls).
  // Grain (u) runs along the length; v follows the perimeter. Each end's profile wobbles a few mm so it isn't machine-straight.
  /**
   * One hand-hewn beam along z, centred on the origin.
   *
   * `w` and `h` are the beam width and height. `c` is the chamfer. `length` is
   * the span along z. `shade` is the base tone. `rand` jitters the ends and
   * the face tones. Returns the geometry, with chamfered sides, grain along
   * the length, and no end caps. Does not add the beam to the scene.
   */
  function hewnBeam(
    w: number,
    h: number,
    c: number,
    length: number,
    shade: number,
    rand: (amount: number) => number,
  ): BufferGeometry {
    const a = w / 2;
    const b = h / 2;
    const profile: Array<[number, number]> = [
      [a - c, -b], [a, -b + c], [a, b - c], [a - c, b],
      [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b],
    ];
    const ends = [-length / 2, length / 2].map(() => profile.map(([px, py]) => [px + rand(0.006), py + rand(0.006)]));
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    let perimeter = 0;
    for (let k = 0; k < profile.length; k += 1) {
      const n = (k + 1) % profile.length;
      const dx = profile[n][0] - profile[k][0];
      const dy = profile[n][1] - profile[k][1];
      const edge = Math.hypot(dx, dy);
      const nx = dy / edge;
      const ny = -dx / edge;
      // Profile faces 0 and 6 are the lower chamfers (normals pointing down-outwards, towards the fire and candles).
      const tone = shade * (k === 0 || k === 6 ? BEAM_EDGE_LIGHT : k % 2 === 0 ? BEAM_EDGE_SHADE : 1 + rand(0.04));
      const z0 = -length / 2;
      const z1 = length / 2;
      const quad = [
        [ends[0][k], z0, perimeter],
        [ends[0][n], z0, perimeter + edge],
        [ends[1][n], z1, perimeter + edge],
        [ends[0][k], z0, perimeter],
        [ends[1][n], z1, perimeter + edge],
        [ends[1][k], z1, perimeter],
      ] as const;
      for (const [[px, py], pz, s] of quad) {
        positions.push(px, py, pz);
        normals.push(nx, ny, 0);
        uvs.push(pz / BEAM_TILE_W, s / BEAM_TILE_H);
        if (k === 7 || k === 0 || k === 6) {
          colors.push(tone * BEAM_UNDER_WARM[0], tone * BEAM_UNDER_WARM[1], tone * BEAM_UNDER_WARM[2]);
        } else {
          colors.push(tone, tone, tone);
        }
      }
      perimeter += edge;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    return geometry;
  }

  {
    // All beams, wall plates and cross beams are merged into one mesh (one draw call). Main beams run 9.2 m along z and bury into both end walls.
    const ceilingUnderside = 3.2 - 0.22 / 2;
    const length = ROOM_D + 0.17;
    const spacing = (ROOM_W - 0.24) / BEAM_COUNT;
    let seed = 20261030;
    /**
     * A signed jitter from the beam seed.
     *
     * `amount` is the largest absolute jitter. Returns a value in
     * `-amount..amount`. Advances the beam seed.
     */
    const rand = (amount: number): number => {
      seed = (seed * 16807) % 2147483647;
      return ((seed / 2147483647) * 2 - 1) * amount;
    };
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    /**
     * Bakes a member into the merged ceiling mesh.
     *
     * `geometry` is the member. `matrix` places it. Returns nothing. Applies
     * the matrix, copies the attributes into the merged buffers, and disposes
     * the member geometry.
     */
    const add = (geometry: BufferGeometry, matrix: Matrix4): void => {
      geometry.applyMatrix4(matrix);
      positions.push(...geometry.getAttribute("position").array);
      normals.push(...geometry.getAttribute("normal").array);
      uvs.push(...geometry.getAttribute("uv").array);
      colors.push(...geometry.getAttribute("color").array);
      geometry.dispose();
    };

    // One timber member centred on (cx, cz), top flush with the ceiling, running along z (or x when alongX).
    /**
     * One timber centred on a ceiling point, top flush with the ceiling.
     *
     * `cx` and `cz` are the centre. `len` is the span. `alongX` runs the
     * timber along x when true, otherwise along z. `width` and `height` are
     * the timber size. Returns nothing. Builds a round log or a hewn beam,
     * jitters its pose, and bakes it into the merged ceiling mesh.
     */
    const member = (cx: number, cz: number, len: number, alongX: boolean, width: number, height: number): void => {
      const shade = 1 + rand(0.06);
      const yaw = (alongX ? Math.PI / 2 : 0) + rand((0.5 * Math.PI) / 180);
      const roll = rand((0.5 * Math.PI) / 180);
      if (ROUND_LOGS) {
        const r = (LOG_RADIUS * height) / BEAM_HEIGHT + rand(0.012);
        const log = new CylinderGeometry(r * 1.05, r * 0.95, len, 20, 1, true).toNonIndexed();
        // Cylinder uv.x wraps round, uv.y runs along; swap so the grain runs down the log in metres.
        const uv = log.getAttribute("uv");
        for (let k = 0; k < uv.count; k += 1) {
          const around = uv.getX(k);
          const along = uv.getY(k);
          uv.setXY(k, (along * len) / BEAM_TILE_W, (around * 2 * Math.PI * r) / BEAM_TILE_H);
        }
        const tone = new Float32Array(uv.count * 3).fill(shade * 0.85);
        log.setAttribute("color", new Float32BufferAttribute(tone, 3));
        const matrix = new Matrix4()
          .makeTranslation(cx, ceilingUnderside - r, cz)
          .multiply(new Matrix4().makeRotationY(yaw))
          .multiply(new Matrix4().makeRotationX(Math.PI / 2));
        add(log, matrix);
      } else {
        const w = width + rand(0.015);
        const h = height + rand(0.015);
        const matrix = new Matrix4()
          .makeTranslation(cx, ceilingUnderside - h / 2, cz)
          .multiply(new Matrix4().makeRotationY(yaw))
          .multiply(new Matrix4().makeRotationZ(roll));
        add(hewnBeam(w, h, BEAM_CHAMFER, len, shade, rand), matrix);
      }
    };

    for (let i = 0; i < BEAM_COUNT; i += 1) {
      const x = ROOM_CX - 0.06 + (i - (BEAM_COUNT - 1) / 2) * spacing + rand(0.02);
      member(x, ROOM_CZ, length, false, BEAM_WIDTH, BEAM_HEIGHT);
    }

    // Wall plates on the inner wall faces (x -4.21 / 4.23, z -3.60 / 5.43); they sit above the window (top 2.15).
    const plate = WALL_PLATE_SIZE / 2 - 0.02;
    member(ROOM.west + plate, ROOM_CZ, length, false, WALL_PLATE_SIZE, WALL_PLATE_SIZE);
    member(ROOM.east - plate, ROOM_CZ, length, false, WALL_PLATE_SIZE, WALL_PLATE_SIZE);
    member(ROOM_CX, ROOM.back + plate, ROOM_W + 0.26, true, WALL_PLATE_SIZE, WALL_PLATE_SIZE);
    member(ROOM_CX, ROOM.front - plate, ROOM_W + 0.26, true, WALL_PLATE_SIZE, WALL_PLATE_SIZE);
    for (const z of CROSS_BEAM_Z) {
      member(ROOM_CX, z, ROOM_W + 0.26, true, BEAM_WIDTH, BEAM_HEIGHT); // Full beam size, so the cross timbers read as bold as the main ones.
    }

    const beamGeometry = new BufferGeometry();
    beamGeometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    beamGeometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
    beamGeometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    beamGeometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    const beamMesh = new Mesh(beamGeometry, beamMat);
    beamMesh.userData.lid = true;
    scene.add(beamMesh);
  }

  // The same rack the builder places. Local coordinates stay put so the scrolls keep their cubbies, and the group shifts to the west wall.
  const shelfCase = makeBookcase({ beam: beamTex, honey: honeyTex, iron, wax: waxCandle, flame: flameMat });
  const shelf = shelfCase.root;
  shelf.userData.kind = "shelf";
  shelf.position.x = ROOM.west - -2.42;
  shelf.position.z = SHELF_SHIFT_Z;
  scene.add(shelf);
  candleFlames.push(...shelfCase.flames);

  // Handmade desk. A placed table moves this group. With none, it stays at the origin.
  const writingDesk = new Group();
  writingDesk.name = "writing-desk";
  scene.add(writingDesk);
  let writing = writingFrame(null);

  const table = makeRoundTable();
  table.userData.kind = "table";
  table.position.set(tableCenter.x, 0, tableCenter.z);
  writingDesk.add(table);

  // Wooden chair pulled up to the table, at the front-left, seat into the table, back
  // toward the room. Built in code: art/hall/wooden-chair.png is a perspective sprite. Decorative only, not a click
  // target. Walks that would pass through it bow round it (walkVia / WALK_CLEAR).
  // Tuning: CHAIR_SPOT (x, z), CHAIR_TURN, CHAIR_TINT, CHAIR_SCALE.
  const CHAIR_SPOT = { x: -0.98, z: 0.98 }; // seat front tucked just under the rim (table radius 1.2)
  const CHAIR_TURN = 0.08; // radians off facing the table centre
  // Cool tint so the honey planks read dark brown, in keeping with the shelf and table,
  // instead of pale orange. Beam grain on this chair goes near-black, so the honey tile stays.
  const CHAIR_TINT = 0x786a62; // Lighter wood for the solid-back chair, cool enough that the firelit faces do not glow orange.
  // Scaled up about the seat centre so the foreground chair reads large. CHAIR_SPOT is
  // unchanged (walkVia routes round it); the seat still tucks under the rim, with a clear gap below the slab.
  const CHAIR_SCALE = 1.18;
  const chairMat = lambert(CHAIR_TINT, honeyTex);
  const chair = new Group();
  // Warmer top rail, so the crest catches the fire. Tuning: CHAIR_RAIL_TINT.
  const CHAIR_RAIL_TINT = 0x8c6e56;
  const chairRailMat = lambert(CHAIR_RAIL_TINT, honeyTex);
  /**
   * A chair box.
   *
   * `w`, `h`, and `d` are the size. `x`, `y`, and `z` are the local centre.
   * `material` defaults to the chair wood. Returns nothing. Tall parts get
   * grain along their length. Adds the mesh to the chair group.
   */
  function chairPart(w: number, h: number, d: number, x: number, y: number, z: number, material = chairMat): void {
    const geometry = new BoxGeometry(w, h, d);
    worldUvs(geometry, w, h, d, FURNITURE_TILE_W * 0.6, FURNITURE_TILE_H * 0.6); // chair: narrower boards
    if (h > Math.max(w, d) * 2) {
      // Upright parts (legs, posts) get grain along their length on the side faces instead of a stack of
      // short horizontal boards: u/v swapped, and one board spans the part's width.
      const uv = geometry.getAttribute("uv");
      const base = new BoxGeometry(w, h, d).getAttribute("uv");
      const across = [d, d, 0, 0, w, w];
      for (const face of [0, 1, 4, 5]) {
        for (let i = face * 4; i < face * 4 + 4; i += 1) {
          uv.setXY(i, (base.getY(i) * h) / (FURNITURE_TILE_W * 0.6), 0.04 + (base.getX(i) * (across[face] ?? w)) / 0.3);
        }
      }
      uv.needsUpdate = true;
    }
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    chair.add(mesh);
  }
  // Local +z is the seat front (towards the table); the back is at -z.
  // Chunkier and solid-backed: thicker legs, posts and seat slab, a solid back panel between
  // the posts, and capped posts. Same footprint (0.48 x 0.46 seat) so CHAIR_SPOT, the walk clearances
  // and the tuck under the rim are unchanged.
  // The seat is a little thinner and lower (local top 0.417, world about 0.50) so a gap shows under the slab.
  // Front legs and the apron drop with it.
  chairPart(0.48, 0.055, 0.46, 0, 0.39, 0); // seat slab
  chairPart(0.5, 0.022, 0.04, 0, 0.352, 0.215); // seat front apron
  for (const [x, z] of [[-0.2, 0.19], [0.2, 0.19]] as const) {
    chairPart(0.075, 0.363, 0.075, x, 0.1815, z); // front legs meet the lowered seat
  }
  for (const x of [-0.2, 0.2]) {
    chairPart(0.08, 1.06, 0.08, x, 0.53, -0.19); // back legs run up into the back posts
    chairPart(0.1, 0.04, 0.1, x, 1.08, -0.19); // post caps
  }
  chairPart(0.48, 0.1, 0.06, 0, 0.99, -0.19, chairRailMat); // top rail
  chairPart(0.46, 0.06, 0.05, 0, 0.53, -0.19); // lower back rail
  // The back panel has its own UVs. Boards run vertically (u/v swapped on the front and back faces) and are
  // wide, so it reads as one or two calm planks instead of a stack of short boards. Tuning: CHAIR_PANEL_TILE (metres
  // across one texture tile, which holds about three boards).
  {
    const CHAIR_PANEL_TILE = 0.5;
    const [w, h, d] = [0.33, 0.39, 0.035];
    const geometry = new BoxGeometry(w, h, d);
    worldUvs(geometry, w, h, d, FURNITURE_TILE_W * 0.6, FURNITURE_TILE_H * 0.6);
    const uv = geometry.getAttribute("uv");
    const base = new BoxGeometry(w, h, d).getAttribute("uv");
    for (let i = 16; i < 24; i += 1) {
      uv.setXY(i, (base.getY(i) * h) / (CHAIR_PANEL_TILE * 2), (base.getX(i) * w) / CHAIR_PANEL_TILE);
    }
    uv.needsUpdate = true;
    const panel = new Mesh(geometry, chairMat);
    panel.position.set(0, 0.75, -0.185);
    chair.add(panel);
  }
  for (const z of [-0.19, 0.19]) {
    chairPart(0.4, 0.05, 0.045, 0, 0.16, z); // stretchers
  }
  chair.scale.setScalar(CHAIR_SCALE);
  chair.position.set(CHAIR_SPOT.x, 0.012, CHAIR_SPOT.z);
  // Pulled up to the table at an angle (three-quarter view from the stand), seat front towards the table.
  chair.rotation.y = Math.atan2(tableCenter.x - CHAIR_SPOT.x, tableCenter.z - CHAIR_SPOT.z) + CHAIR_TURN;
  writingDesk.add(chair);

  // Red rug under the table (top-down texture derived from art/hall/red-rug.png's palette; that sprite is in perspective).
  // A long runner from near the hearth toward the camera. The front edge stays short of the stand,
  // and the texture is turned so its long axis runs along z.
  const RUG_W = 3.6;
  const RUG_D = 5.0;
  const RUG_Z = 0.9;
  const rugTex = new TextureLoader().load(rugUrl);
  rugTex.colorSpace = SRGBColorSpace;
  rugTex.minFilter = LinearMipmapLinearFilter;
  rugTex.magFilter = LinearFilter;
  rugTex.anisotropy = 8;
  rugTex.center.set(0.5, 0.5);
  rugTex.rotation = Math.PI / 2;
  const rug = new Mesh(new BoxGeometry(RUG_W, 0.012, RUG_D), [
    lambert(0x3a0a08),
    lambert(0x3a0a08),
    new MeshLambertMaterial({ map: rugTex }),
    lambert(0x3a0a08),
    lambert(0x3a0a08),
    lambert(0x3a0a08),
  ]);
  rug.position.set(0, 0.006, RUG_Z);
  scene.add(rug);

  // Contact shadows: soft dark blobs where furniture meets the floor, so nothing looks pasted on (the scene has no
  // real shadow maps). Tuning: CONTACT_SHADOW (peak opacity, 0 = off); per-piece size and strength below.
  const CONTACT_SHADOW = 0.6;
  const contactTex = radialTexture([
    [0, "rgba(12,6,2,1)"],
    [0.55, "rgba(12,6,2,0.7)"],
    [1, "rgba(12,6,2,0)"],
  ]);
  const contactGeometry = new PlaneGeometry(1, 1);
  contactGeometry.rotateX(-Math.PI / 2);
  /**
   * A soft dark blob on the floor under a piece of furniture.
   *
   * `w` and `d` are the blob size. `x` and `z` are the floor point.
   * `strength` scales the opacity. `parent` defaults to the scene. Returns
   * nothing. Adds the blob to `parent`.
   */
  const contactShadow = (w: number, d: number, x: number, z: number, strength: number, parent: Object3D = scene): void => {
    const blob = new Mesh(
      contactGeometry,
      new MeshBasicMaterial({ map: contactTex, transparent: true, opacity: CONTACT_SHADOW * strength, depthWrite: false }),
    );
    blob.scale.set(w, 1, d);
    blob.position.set(x, 0.009, z);
    blob.renderOrder = 1;
    parent.add(blob);
  };
  contactShadow(3.0, 3.0, tableCenter.x, tableCenter.z, 0.75, writingDesk); // round table (pedestal + legs) on the rug
  contactShadow(0.95 * CHAIR_SCALE, 0.95 * CHAIR_SCALE, CHAIR_SPOT.x, CHAIR_SPOT.z, 0.7, writingDesk);
  for (const cx of CABINET_X) {
    contactShadow(CABINET_W + 0.35, CABINET_D + 0.4, cx, ROOM.back + CABINET_D / 2, 0.8);
  }
  contactShadow(1.0 + (SHELF_FRONT - -1.94), 3.3, ROOM.west + 0.26 + (SHELF_FRONT - -1.94) / 2, 0.05 + SHELF_SHIFT_Z, 0.7); // bookshelf plinth against the left wall
  contactShadow(1.6, 0.45, FRONT_DOOR_X, ROOM.front - 0.13, 0.6); // door step

  // Floor wear and light pools. Boards around the rug are darkened by foot traffic (a soft band that fades out from
  // the rug's edge), and the window lantern and the door sconce each throw a small warm pool onto the planks.
  // Tuning: FLOOR_WEAR (opacity, 0 = off), FLOOR_WEAR_BAND (m), LIGHT_POOL (additive peak).
  const FLOOR_WEAR = 0.45;
  const FLOOR_WEAR_BAND = 0.45;
  const LIGHT_POOL = 0.22;
  if (FLOOR_WEAR > 0) {
    const pad = FLOOR_WEAR_BAND;
    const wearW = RUG_W + pad * 2;
    const wearD = RUG_D + pad * 2;
    const wearTex = pixelTexture(96, 64, (ctx, w, h) => {
      const px = (pad / wearW) * w;
      const pz = (pad / wearD) * h;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          // distance outside the rug rectangle, in band units (0 at the rug edge, 1 at the band's outer edge)
          const ox = Math.max(px - x, x - (w - 1 - px), 0) / px;
          const oz = Math.max(pz - y, y - (h - 1 - pz), 0) / pz;
          const d = Math.min(1, Math.hypot(ox, oz));
          const a = (1 - d) ** 1.6 * (0.85 + (((x * 7 + y * 13) % 5) / 5) * 0.3);
          ctx.fillStyle = `rgba(20,10,4,${a.toFixed(3)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });
    wearTex.magFilter = LinearFilter;
    const wear = new Mesh(
      new PlaneGeometry(wearW, wearD),
      new MeshBasicMaterial({ map: wearTex, transparent: true, opacity: FLOOR_WEAR, depthWrite: false }),
    );
    wear.rotation.x = -Math.PI / 2;
    wear.position.set(0, 0.003, RUG_Z);
    scene.add(wear);
  }
  if (LIGHT_POOL > 0) {
    const poolMat = new MeshBasicMaterial({
      map: radialTexture([
        [0, `rgba(255,160,80,${LIGHT_POOL})`],
        [0.55, `rgba(255,140,60,${LIGHT_POOL * 0.35})`],
        [1, "rgba(255,140,60,0)"],
      ]),
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    for (const [x, z, size] of [
      [ROOM.east - 0.53, LANTERN.z + 0.1, 1.7], // Under the window lantern, which sits toward the back corner.
      [-1.2, ROOM.front - 0.43, 1.5], // under the door sconce
    ] as const) {
      const pool = new Mesh(new PlaneGeometry(size, size), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, 0.026, z);
      scene.add(pool);
    }
  }

  // Ink pot with a quill standing in it, right of the scroll. Decorative only.
  // Tuning: INK_AT (x, z on the table).
  const INK_AT = { x: INK_XZ.x, z: INK_XZ.z };
  const inkGlass = new MeshLambertMaterial({ color: 0x1c2430, emissive: 0x05080c });
  const inkPot = new Group();
  const potBody = new Mesh(new CylinderGeometry(0.06, 0.07, 0.07, 10), inkGlass);
  potBody.position.y = 0.035;
  const potNeck = new Mesh(new CylinderGeometry(0.032, 0.04, 0.03, 10), inkGlass);
  potNeck.position.y = 0.085;
  const potLip = new Mesh(new TorusGeometry(0.032, 0.007, 4, 10), lambert(0x3a3430));
  potLip.rotation.x = Math.PI / 2;
  potLip.position.y = 0.1;
  inkPot.add(potBody, potNeck, potLip);
  inkPot.position.set(INK_AT.x, TABLE_TOP, INK_AT.z);
  writingDesk.add(inkPot);
  const quill = new Group();
  const shaft = new Mesh(new CylinderGeometry(0.005, 0.007, 0.42, 5), lambert(0xe8dcc4));
  shaft.position.y = 0.21;
  const vane = new Mesh(new CylinderGeometry(0.004, 0.045, 0.3, 6), lambert(0xb08e66)); // brown feather (quill-pen.png)
  vane.scale.z = 0.18; // flatten into a feather blade
  vane.position.y = 0.27;
  quill.add(shaft, vane);
  quill.position.set(INK_AT.x, TABLE_TOP + 0.04, INK_AT.z);
  quill.rotation.set(-0.32, 0.4, -0.3); // leaning back and out of the pot
  writingDesk.add(quill);

  // Tankard: open 3D mug with iron hoops, amber beer, and a foam head. Click still drinks with drink.ts timing.
  // Tuning: MUG_H, MUG_R_TOP/BOT, MUG_WALL, beer fill (beerLevel 0–1 of inner height).
  const MUG_H = 0.22;
  const MUG_R_TOP = 0.105;
  const MUG_R_BOT = 0.09;
  const MUG_WALL = 0.012;
  const MUG_INNER_TOP = MUG_R_TOP - MUG_WALL;
  const MUG_INNER_BOT = MUG_R_BOT - MUG_WALL;
  const mug = new Group();
  mug.userData.kind = "mug";
  const hoop = lambert(0x3a3430);
  const beerMat = new MeshLambertMaterial({
    color: 0xb56a18,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    flatShading: true,
  });
  const beerDeep = new MeshLambertMaterial({
    color: 0x6e3a0c,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    flatShading: true,
  });
  const outer = new Mesh(new CylinderGeometry(MUG_R_TOP, MUG_R_BOT, MUG_H, 12, 1, true), wood);
  outer.position.y = MUG_H / 2;
  const mugFloor = new Mesh(new CylinderGeometry(MUG_INNER_BOT, MUG_INNER_BOT, 0.02, 12), woodDark);
  mugFloor.position.y = 0.01;
  const mugInner = new Mesh(
    new CylinderGeometry(MUG_INNER_BOT, MUG_INNER_TOP, MUG_H - 0.02, 12, 1, true),
    new MeshLambertMaterial({ color: 0x5a3a22, map: woodTex, flatShading: true, side: BackSide }),
  );
  mugInner.position.y = MUG_H / 2 + 0.005;
  const mugRim = new Mesh(new TorusGeometry((MUG_R_TOP + MUG_INNER_TOP) / 2, MUG_WALL * 0.48, 5, 14), wood);
  mugRim.rotation.x = Math.PI / 2;
  mugRim.position.y = MUG_H;
  const handle = new Mesh(new TorusGeometry(0.07, 0.018, 5, 12, Math.PI), woodDark);
  handle.position.set(MUG_R_TOP + 0.01, MUG_H * 0.48, 0);
  handle.rotation.y = Math.PI / 2;
  handle.rotation.z = Math.PI / 2;
  mug.add(outer, mugFloor, mugInner, mugRim, handle);
  for (const y of [0.045, 0.175]) {
    const r = y > 0.1 ? MUG_R_TOP * 0.99 : MUG_R_BOT * 1.02;
    const band = new Mesh(new CylinderGeometry(r, r, 0.022, 12, 1, true), hoop);
    band.scale.setScalar(1.04);
    band.position.y = y;
    mug.add(band);
  }
  let beerLevel = 0.96;
  let foamBaseY = 0.2;
  const liquid = new Group();
  const beer = new Mesh(new CylinderGeometry(1, 1, 1, 12), beerMat);
  const beerGlow = new Mesh(new CylinderGeometry(1, 1, 1, 12), beerDeep);
  beerGlow.scale.setScalar(0.92);
  const foam = new Group();
  const blobs: Array<[number, number, number, number]> = [
    [0, 0.018, 0, 0.052],
    [-0.035, 0.012, 0.028, 0.038],
    [0.04, 0.01, -0.018, 0.036],
    [0.008, 0.036, -0.028, 0.03],
    [-0.018, 0.04, 0.018, 0.026],
    [0.022, 0.028, 0.03, 0.022],
  ];
  for (const [x, y, z, radius] of blobs) {
    const blob = new Mesh(new SphereGeometry(radius, 8, 6), foamMat);
    blob.position.set(x, y, z);
    blob.scale.y = 0.7;
    foam.add(blob);
  }
  liquid.add(beer, beerGlow, foam);
  mug.add(liquid);
  /**
   * Rebuilds the beer and its glow to the current fill, and rests the foam on
   * top.
   *
   * Takes no parameters. Returns nothing. Disposes the old beer geometries,
   * builds new ones from `beerLevel`, and moves the foam to the new surface.
   */
  function fitBeer(): void {
    const usable = MUG_H - 0.04;
    const h = Math.max(0.02, usable * beerLevel);
    const t = beerLevel;
    const rBot = MUG_INNER_BOT * 0.92;
    const rTop = (MUG_INNER_BOT + (MUG_INNER_TOP - MUG_INNER_BOT) * t) * 0.92;
    beer.geometry.dispose();
    beer.geometry = new CylinderGeometry(rTop, rBot, h, 12);
    beer.position.y = 0.02 + h / 2;
    beerGlow.geometry.dispose();
    beerGlow.geometry = new CylinderGeometry(rTop * 0.9, rBot * 0.9, h * 0.85, 12);
    beerGlow.position.y = 0.02 + (h * 0.85) / 2;
    foamBaseY = 0.02 + h;
    foam.position.y = foamBaseY;
  }
  fitBeer();
  mug.position.set(MUG_HOME.x, MUG_HOME.y, MUG_HOME.z);
  scene.add(mug);

  // Coins: gold faces with a darker milled rim. The raven's perch is above them.
  const coinRim = lambert(0xb07a24);
  {
    const perchWood = lambert(0x7a5a40, honeyTex);
    const perchBase = new Mesh(new CylinderGeometry(0.09, 0.1, 0.03, 10), perchWood);
    perchBase.position.set(RAVEN_HOME.x, TABLE_TOP + 0.015, RAVEN_HOME.z);
    const perchPost = new Mesh(new CylinderGeometry(0.016, 0.02, RAVEN_PERCH_H, 6), perchWood);
    perchPost.position.set(RAVEN_HOME.x, TABLE_TOP + RAVEN_PERCH_H / 2, RAVEN_HOME.z);
    const perchBar = new Mesh(new CylinderGeometry(0.014, 0.014, 0.26, 6), perchWood);
    perchBar.rotation.z = Math.PI / 2;
    perchBar.position.set(RAVEN_HOME.x, TABLE_TOP + RAVEN_PERCH_H, RAVEN_HOME.z);
    writingDesk.add(perchBase, perchPost, perchBar);
  }

  const coins: Coin[] = [];
  const coinHomes = COIN_XZ.map((spot) => new Vector3(spot.x, TABLE_TOP + 0.02, spot.z));
  for (let index = 0; index < coinHomes.length; index += 1) {
    const home = coinHomes[index];
    if (!home) {
      continue;
    }

    const mesh = new Mesh(new CylinderGeometry(0.075, 0.075, 0.025, 12), [coinRim, gold, gold]);
    mesh.position.copy(home);
    mesh.userData.kind = "coin";
    mesh.userData.index = index;
    writingDesk.add(mesh);
    coins.push({ mesh, index, home, flipStart: 0, flipMs: 0 });
  }

  for (const pile of COIN_STACKS) {
    const stack = new Group();
    for (let layer = 0; layer < pile.count; layer += 1) {
      const disc = new Mesh(new CylinderGeometry(0.075, 0.075, 0.025, 12), [coinRim, gold, gold]);
      disc.position.y = 0.0125 + layer * 0.025;
      disc.rotation.y = layer * 0.4;
      stack.add(disc);
    }
    stack.position.set(pile.x, TABLE_TOP, pile.z);
    writingDesk.add(stack);
  }

  const pressStamp = new Group();
  const stampHandle = new Mesh(new CylinderGeometry(0.018, 0.018, 0.14, 6), woodDark);
  stampHandle.position.y = 0.1;
  const stampFoot = new Mesh(new CylinderGeometry(0.05, 0.05, 0.03, 8), waxMat);
  stampFoot.position.y = 0.02;
  pressStamp.add(stampHandle, stampFoot);
  pressStamp.position.set(-0.08, 1.4, 0.02);
  pressStamp.visible = false;
  scene.add(pressStamp);
  const sealKnife = new Group();
  const knifeHandle = new Mesh(new BoxGeometry(0.02, 0.12, 0.018), lambert(0x6a3a22));
  const knifeBlade = new Mesh(new BoxGeometry(0.012, 0.16, 0.004), lambert(0xc8c2b4));
  knifeBlade.position.y = 0.13;
  sealKnife.add(knifeHandle, knifeBlade);
  sealKnife.visible = false;
  scene.add(sealKnife);

  // Perched raven: a rounded body tilted head-up, a fuller chest, a round head with a heavy dark beak
  // and glinting eyes, wings folded along the sides (they open only while flapping or flying in), a fanned tail and
  // legs with toes gripping the perch bar. Root origin = body centre (0.1 above the bar), facing local -z as before.
  // Tuning: RAVEN_TILT (rad, head up), RAVEN_SPREAD (rad, how far the wings swing out when open), colours below.
  const RAVEN_TILT = 0.5;
  const RAVEN_SPREAD = 1.35;
  /**
   * The perched raven: body, head, folded wings, and the joints the flap
   * opens.
   *
   * Takes no parameters. Returns the root and the head, wing, and fold groups.
   * Builds those meshes. Does not add the raven to the scene.
   */
  function buildRaven(): { root: Group; head: Group; wingL: Group; wingR: Group; foldL: Group; foldR: Group } {
    const root = new Group();
    const sheen = lambert(0x252a36); // blue-black sheen on the wings and tail
    const darkBeak = lambert(0x26262a);
    const eyeMat = new MeshBasicMaterial({ color: 0x5a5248 }); // a dull glint, not a white dot
    const torso = new Group();
    torso.rotation.x = RAVEN_TILT;
    root.add(torso);
    const body = new Mesh(new SphereGeometry(0.085, 10, 8), ravenMat);
    body.scale.set(0.95, 0.95, 1.55);
    torso.add(body);
    const chest = new Mesh(new SphereGeometry(0.07, 10, 8), ravenMat);
    chest.position.set(0, -0.012, -0.06);
    torso.add(chest);
    const tail = new Mesh(new ConeGeometry(0.06, 0.2, 5), sheen);
    tail.rotation.x = -Math.PI / 2; // apex towards the body, base fanning out behind
    tail.scale.set(1, 1, 0.28);
    tail.position.set(0, -0.012, 0.2);
    torso.add(tail);
    /**
     * One wing.
     *
     * `side` is -1 or +1. Returns the wing group and its fold joint. The fold
     * swings the feathers out from the body. Adds the wing to the torso.
     */
    const makeWing = (side: number): { wing: Group; fold: Group } => {
      const wing = new Group();
      wing.position.set(side * 0.065, 0.025, -0.06); // shoulder
      const fold = new Group();
      wing.add(fold);
      const feathers = new Mesh(new SphereGeometry(0.08, 8, 6), sheen);
      feathers.scale.set(0.5, 0.28, 1.75);
      feathers.position.set(side * 0.008, 0, 0.11); // lies back along the body when folded
      fold.add(feathers);
      const tip = new Mesh(new ConeGeometry(0.022, 0.09, 4), sheen);
      tip.rotation.x = Math.PI / 2; // primaries trailing back past the body
      tip.scale.set(1, 1, 0.4);
      tip.position.set(side * 0.004, -0.004, 0.25);
      fold.add(tip);
      torso.add(wing);
      return { wing, fold };
    };
    const left = makeWing(-1);
    const right = makeWing(1);
    const head = new Group();
    head.position.set(0, 0.1, -0.12);
    root.add(head);
    const skull = new Mesh(new SphereGeometry(0.058, 10, 8), ravenMat);
    skull.scale.set(0.92, 0.95, 1.12);
    head.add(skull);
    const beak = new Mesh(new ConeGeometry(0.022, 0.085, 6), darkBeak);
    beak.rotation.x = -Math.PI / 2 - 0.18; // forward (-z) and a touch down
    beak.scale.set(0.9, 1, 1.2);
    beak.position.set(0, -0.008, -0.088);
    head.add(beak);
    for (const side of [-1, 1]) {
      const eye = new Mesh(new BoxGeometry(0.008, 0.008, 0.008), eyeMat);
      eye.position.set(side * 0.047, 0.012, -0.03);
      head.add(eye);
      const leg = new Mesh(new CylinderGeometry(0.006, 0.006, 0.075, 5), darkBeak);
      leg.position.set(side * 0.03, -0.062, 0.0);
      root.add(leg);
      for (const yaw of [-0.4, 0, 0.4]) {
        const toe = new Mesh(new BoxGeometry(0.006, 0.006, 0.035), darkBeak);
        toe.rotation.y = yaw;
        toe.position.set(side * 0.03 + Math.sin(yaw) * -0.015, -0.098, -0.014);
        root.add(toe);
      }
    }
    return { root, head, wingL: left.wing, wingR: right.wing, foldL: left.fold, foldR: right.fold };
  }

  const bird = buildRaven();
  let wingOpen = 0;
  let petUntil = 0;
  const CHAIR_FADE_RADIUS = 0.6;
  let chairFade = 1;
  const raven = bird.root;
  raven.userData.kind = "raven";
  scene.add(raven);

  // Empty table: no parchment on the surface. An invisible hit + the HTML "New scroll" CTA start writing.
  const blank = new Group();
  blank.userData.kind = "blank";
  const blankHit = new Mesh(
    new BoxGeometry(OPEN_SHEET_W * 0.7, 0.04, OPEN_SHEET_D * 0.55),
    new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  blank.add(blankHit);
  blank.position.set(SCROLL_AT.x, SCROLL_AT.y, SCROLL_AT.z);
  writingDesk.add(blank);
  blank.visible = false;
  const sceneReady = yardReady.then((pieces) => {
    writing = deskFrame(pieces);
    writingDesk.position.set(writing.x, writing.y, writing.z);
    writingDesk.rotation.y = writing.yaw;
    syncShellTable();
  });
  // The first frames paint before the yard import finishes. Keep the cover up
  // until the pieces and the desk are in, then fade it off.
  holdArrivalCover(entryLight(), sceneReady, fadeEntryLight);

  const parcel = new Mesh(new CylinderGeometry(0.04, 0.04, 0.22, 6), lambert(0xd8c7a2, pageTex));
  parcel.rotation.z = Math.PI / 2;
  parcel.visible = false;
  scene.add(parcel);

  // The only heading. The camera is a child, so the eyes use this same yaw.
  const stance = new Object3D();
  stance.name = "visitor";
  document.body.dataset.arrival = "scene";
  // Already the pulled-back arrival. Starting on the step and jumping back reads as a cut.
  const opening = doorView(fallbackFrontDoor.position, fallbackFrontDoor.yaw);
  stance.position.set(opening.stand.x, 0, opening.stand.z);
  stance.rotation.y = yawToFace(opening.stand, opening.look);
  scene.add(stance);
  const neck = new Object3D();
  neck.position.y = STAND_EYE;
  stance.add(neck);
  const camera = new PerspectiveCamera(fovFor("stand"), 1, 0.08, 360);
  neck.add(camera);

  // Screen vignette and floor haze, both inside the WebGL scene so the HTML HUD is never touched.
  // Vignette: a camera-attached quad (no depth test, drawn last) resized to the view every frame; warm-dark edges.
  // Haze: a faint additive warm glow lying just above the floor between hearth and table (light spilling from the fire).
  // Tuning: VIGNETTE (0..1 edge darkness), FLOOR_HAZE (0..1 peak glow).
  // FLOOR_EDGE_DARK adds a second camera quad darkening the bottom FLOOR_EDGE_H of the view, so the near floor
  // corners fall off, and the radial vignette starts a little further in (VIGNETTE_START).
  const VIGNETTE = 0.8;
  const VIGNETTE_START = 0.56;
  const FLOOR_EDGE_DARK = 0.3; // How dark the near floor corners go. Moderate, so the foreground is not a black band.
  const FLOOR_EDGE_H = 0.3;
  const FLOOR_HAZE = 0.16;
  /**
   * A radial canvas gradient.
   *
   * `stops` are offset and CSS colour pairs. Returns the canvas texture in
   * sRGB. Creates a canvas and paints the gradient. A missing 2d context
   * still returns a texture, with an unpainted canvas.
   */
  function radialTexture(stops: Array<[number, string]>): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      for (const [at, color] of stops) {
        g.addColorStop(at, color);
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }
  const vignette = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      map: radialTexture([
        [0, "rgba(22,15,10,0)"],
        [VIGNETTE_START, "rgba(22,15,10,0)"],
        [1, `rgba(22,15,10,${VIGNETTE})`],
      ]),
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  vignette.position.z = -0.1;
  vignette.renderOrder = 999;
  vignette.frustumCulled = false;
  camera.add(vignette);
  const edgeCanvas = document.createElement("canvas");
  edgeCanvas.width = 64;
  edgeCanvas.height = 64;
  const edgeCtx = edgeCanvas.getContext("2d");
  if (edgeCtx) {
    // Bottom band: clear at the top, dark at the bottom, darker still towards the corners.
    const g = edgeCtx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, "rgba(16,11,8,0)");
    g.addColorStop(1, `rgba(16,11,8,${FLOOR_EDGE_DARK})`);
    edgeCtx.fillStyle = g;
    edgeCtx.fillRect(0, 0, 64, 64);
    const side = edgeCtx.createLinearGradient(0, 0, 64, 0);
    side.addColorStop(0, `rgba(16,11,8,${FLOOR_EDGE_DARK * 0.5})`);
    side.addColorStop(0.3, "rgba(16,11,8,0)");
    side.addColorStop(0.7, "rgba(16,11,8,0)");
    side.addColorStop(1, `rgba(16,11,8,${FLOOR_EDGE_DARK * 0.5})`);
    edgeCtx.globalCompositeOperation = "source-atop";
    edgeCtx.fillStyle = side;
    edgeCtx.fillRect(0, 0, 64, 64);
  }
  const floorEdgeTex = new CanvasTexture(edgeCanvas);
  floorEdgeTex.colorSpace = SRGBColorSpace;
  const floorEdge = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: floorEdgeTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }),
  );
  floorEdge.position.z = -0.1;
  floorEdge.renderOrder = 998;
  floorEdge.frustumCulled = false;
  camera.add(floorEdge);
  /**
   * Sizes the vignette and the floor-edge darkening to the current camera.
   *
   * Takes no parameters. Returns nothing. Scales both quads from the current
   * field of view and aspect, and parks the floor-edge quad on the bottom of
   * the view. The vignette is stretched so its rim reaches past the screen
   * corners.
   */
  function fitVignette(): void {
    const h = 2 * 0.1 * Math.tan(((camera.fov / 2) * Math.PI) / 180);
    // Corners must stay dark too: stretch the circle so its rim reaches past the screen corners.
    vignette.scale.set(h * camera.aspect * 1.42, h * 1.42, 1);
    floorEdge.scale.set(h * camera.aspect, h * FLOOR_EDGE_H, 1);
    floorEdge.position.y = -h / 2 + (h * FLOOR_EDGE_H) / 2;
  }
  const haze = new Mesh(
    new PlaneGeometry(6.5, 5.5),
    new MeshBasicMaterial({
      map: radialTexture([
        [0, `rgba(255,150,70,${FLOOR_HAZE})`],
        [0.5, `rgba(255,130,60,${FLOOR_HAZE * 0.45})`],
        [1, "rgba(255,120,50,0)"],
      ]),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  );
  haze.rotation.x = -Math.PI / 2;
  haze.position.set(0.05, 0.03, ROOM.back + 2.4);
  scene.add(haze);

  let scrolls: ScrollMesh[] = [];
  let openScroll: ScrollMesh | null = null;
  let seatedId = "";
  let hoverId = "";
  let sealedRest = false;
  let deliveryWaiting = false;
  let pickingCubby = false;
  let cubbyChoice: ((index: number) => void) | null = null;
  let cancelChoice: (() => void) | null = null;
  // Hover highlight (visual only, no new behaviour): a faint warm light that fades in just in front of the clickable
  // object under the pointer (shelf/table/window from the start view; coins, mug, raven and the blank prompt at the
  // table). Shelf scrolls keep their own lift instead. Tuning: HOVER_GLOW (peak intensity), HOVER_GLOW_RANGE.
  const HOVER_GLOW = 0.9;
  const HOVER_GLOW_RANGE = 1.5;
  let hoverTarget: Object3D | null = null;
  const hoverGlow = new PointLight(0xffc890, 0, HOVER_GLOW_RANGE, 1.6);
  scene.add(hoverGlow);
  const hoverBox = new Box3();
  const hoverAt = new Vector3();
  const hoverSpot = new Vector3();
  const hoverEye = new Vector3();
  /**
   * Remembers the pickable under the pointer and the point the hover light
   * should sit on.
   *
   * `object` is the hit mesh, or null when nothing is hovered. Returns
   * nothing. Walks up to the pickable root. A repeat of the same root is
   * ignored. Stores the hover target and, when a root is found, the point
   * just above its centre.
   */
  function setHoverTarget(object: Object3D | null): void {
    let root = object;
    while (root && !pickables.includes(root)) {
      root = root.parent;
    }
    if (root === hoverTarget) {
      return;
    }
    hoverTarget = root;
    if (root) {
      hoverBox.setFromObject(root);
      hoverBox.getCenter(hoverAt);
      hoverAt.y = Math.min(hoverAt.y + 0.1, hoverBox.max.y + 0.15);
    }
  }
  /**
   * Eases the hover light toward the pickable, or off when nothing is hovered.
   *
   * `dt` is the frame time in seconds. Returns nothing. A dark light snaps
   * into place, because that jump cannot be seen. A lit light eases across,
   * so it does not jump onto the next roll. Moves the hover light and eases
   * its intensity. A scripted move turns the light off.
   */
  function updateHoverGlow(dt: number): void {
    const on = hoverTarget !== null && !scripted;
    if (on) {
      camera.getWorldPosition(hoverEye);
      const toEye = hoverEye.sub(hoverAt);
      const step = Math.min(0.55, toEye.length() * 0.5);
      hoverSpot.copy(hoverAt).addScaledVector(toEye.normalize(), step);
      const dark = hoverGlow.intensity < 0.05;
      const next = hoverLightAt(hoverGlow.position, hoverSpot, dark || reducedMotion() ? 1 : Math.min(1, dt * 10));
      hoverGlow.position.set(next.x, next.y, next.z);
    }
    const goal = on ? HOVER_GLOW : 0;
    hoverGlow.intensity += (goal - hoverGlow.intensity) * Math.min(1, dt * 10);
  }
  let job: Job | null = null;
  let scripted = false;
  let moveToken = 0;
  let guideTicket = 0;
  let guideMoveId = 0;
  let phase = 0;
  let gazePitch: number | null = DOOR_VIEW_PITCH;
  let gazeX = 0;
  let gazeZ = 0;
  let gaze: Gaze = { eye: STAND_EYE, sway: 0, roll: 0, gait: 0, phase: 0 };
  let carrying = false;
  let view: HallView = "gate";
  let shot: Shot = "gate";
  let pitch = DOOR_VIEW_PITCH;
  let snap = true;
  let crickets = false;
  let gateOpen = false;
  let windowRaw = 0;
  let windowOpen = 0;
  let windowGoal = 0;
  let drunkUntil = 0;
  let drinkBegan = 0;
  let drinkSipped = false;
  let flapUntil = 0;
  const pickables: Object3D[] = [];
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const mouthAt = new Vector3();
  const mouthAim = new Vector3();
  const timer = new Timer();
  const scratch = new Vector3();
  const sheetCorner = new Vector3();

  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  wallStoneTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  floorTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  ceilingTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  beamTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  /**
   * Matches the camera and the drawing buffer to the canvas.
   *
   * Takes no parameters. Returns nothing. A canvas smaller than two pixels is
   * left alone. Otherwise sets the camera aspect and the renderer size.
   */
  function resize(): void {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 2 || height < 2) {
      return;
    }

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  resize();
  const observer = new ResizeObserver(() => {
    resize();
  });
  observer.observe(canvas);

  // Rolled drafts (shelf look): slim, long, pale cream parchment rolls that lie on their sides along the shelf, so the
  // room sees the roll's length: a spiral end, the outer sheet's edge curling proud of the roll with a lighter lip,
  // a wide ribbon band in the draft's colour tied off-centre with a wax seal and two short tails facing the room.
  // Rolled-mesh local axes: y = roll axis, +x = the side facing the room (layoutShelf turns it so), +z = down.
  // Children of the rolled mesh hide with it when the scroll lies open.
  // Tuning: SCROLL_RADIUS, SCROLL_LENGTH, RIBBON_COLORS, RIBBON_AT (offset of the tie from the roll's centre).
  const RIBBON_AT = 0.05;
  const RIBBON_COLORS = [0xb02a2a, 0xc8562c, 0x3f7a3a, 0x2f5a9a, 0xd0a030, 0x7a3068];
  const scrollEndTex = pixelTexture(16, 16, (ctx, w, h) => {
    ctx.fillStyle = "#f6ead0";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#bfa274";
    let a = 0;
    for (let r = 1.2; r < 7.2; r += 0.16) {
      a += 0.5;
      ctx.fillRect(Math.round(w / 2 + Math.cos(a) * r - 0.5), Math.round(h / 2 + Math.sin(a) * r - 0.5), 1, 1);
    }
    ctx.fillStyle = "#b89c70";
    ctx.fillRect(7, 7, 1, 1);
  });
  // Faint pixel shading along the roll: a darker underside band and a few fibres, so it reads as rolled paper.
  const scrollSideTex = pixelTexture(16, 32, (ctx, w, h) => {
    ctx.fillStyle = "#e7d3a8";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e2cfa6";
    ctx.fillRect(0, 0, 3, h);
    ctx.fillRect(w - 3, 0, 3, h);
    ctx.fillStyle = "#d6c094";
    ctx.fillRect(0, 0, 1, h);
    ctx.fillRect(w - 1, 0, 1, h);
    ctx.fillStyle = "#e8d8b4";
    for (let k = 0; k < 9; k += 1) {
      ctx.fillRect((k * 7) % (w - 6) + 3, (k * 11) % h, 1, 3);
    }
  });
  const scrollEnd = lambert(0xf0ecd0, scrollEndTex, 0x16140a);
  const scrollBody = lambert(0xe7d3a8, scrollSideTex, 0x1c1808);
  const scrollLip = lambert(0xfff8d0, undefined, 0x221e0c); // the curled outer edge, a shade lighter
  const ribbonMats = RIBBON_COLORS.map((color) => lambert(color, undefined, (color >> 1) & 0x5f5f5f));
  const sealRed = lambert(0x8e1622, undefined, 0x2a0408);
  const sealGold = lambert(0xc89a2a, undefined, 0x2a1c04);
  // Tuning: SCROLL_SHADOW (opacity, 0 = off).
  const SCROLL_SHADOW = 0.5;
  const scrollShadowGeometry = new PlaneGeometry(0.09, SCROLL_LENGTH * 1.1);
  const scrollShadowMat = new MeshBasicMaterial({
    map: radialTexture([
      [0, "rgba(10,5,2,1)"],
      [0.6, "rgba(10,5,2,0.6)"],
      [1, "rgba(10,5,2,0)"],
    ]),
    transparent: true,
    opacity: SCROLL_SHADOW,
    depthWrite: false,
  });
  const inkCanvas = document.createElement("canvas");
  inkCanvas.width = 512;
  inkCanvas.height = 720;
  const inkDraw = inkCanvas.getContext("2d");
  const inkTex = new CanvasTexture(inkCanvas);
  inkTex.colorSpace = SRGBColorSpace;
  inkTex.anisotropy = 4;
  const inkMat = new MeshLambertMaterial({
    map: inkTex,
    color: 0xe7d3a8,
    emissive: 0x2a2214,
    emissiveMap: inkTex,
  });
  let inkTitle = "";
  let inkBody = "";
  let inkCaret = 0;
  let inkField: "title" | "body" = "body";
  let inkFocused = false;
  let inkBlink = false;
  let inkFont = "\"Source Serif 4\", \"Palatino Linotype\", Palatino, serif";
  let inkOffset = 0;
  let inkExtent = inkCanvas.height;
  let inkPinCaret = false;

  /**
   * Draws the parchment, the title, the body, and the caret into the page
   * texture.
   *
   * `blink` is whether the caret is in its visible half. Returns nothing. A
   * missing drawing context leaves the texture alone. Lays out the ink, keeps
   * the caret in view when a write asked for that, paints the page, and marks
   * the texture dirty.
   */
  function paintInk(blink: boolean): void {
    const pen = inkDraw;
    if (!pen) {
      return;
    }

    const w = inkCanvas.width;
    const h = inkCanvas.height;
    pen.fillStyle = "#e7d3a8";
    pen.fillRect(0, 0, w, h);
    pen.fillStyle = "rgba(90, 50, 20, 0.18)";
    pen.fillRect(0, 0, 18, h);
    pen.fillRect(w - 18, 0, 18, h);
    const showCaret = inkFocused && blink;
    /**
     * A text-width function for one font size and weight, using the page
     * canvas.
     *
     * `size` is the font size in pixels. `weight` is the CSS weight. Returns a
     * function that measures a sample string. Sets the canvas font when that
     * function runs.
     */
    const measureOf = (size: number, weight: string) => {
      pen.font = weight + " " + size + "px " + inkFont;
      return (sample: string): number => pen.measureText(sample).width;
    };
    const titleCaret = inkField === "title" ? inkCaret : null;
    const bodyCaret = inkField === "body" ? inkCaret : null;
    const titleLines = layoutInk(inkTitle, w - 80, titleCaret, measureOf(INK_TITLE_SIZE, "600"));
    const bodyLines = layoutInk(inkBody, w - 80, bodyCaret, measureOf(INK_BODY_SIZE, "400"));
    const afterTitle = INK_TITLE_Y + titleLines.length * (INK_TITLE_SIZE + INK_LINE_GAP);
    const bodyEnd = afterTitle + INK_BLOCK_GAP + bodyLines.length * (INK_BODY_SIZE + INK_LINE_GAP);
    inkExtent = bodyEnd + INK_TITLE_Y;
    if (inkPinCaret) {
      // A write asked to keep the caret in view. Scroll only then, so a blink
      // does not jump the page.
      const lines = inkField === "title" ? titleLines : bodyLines;
      const size = inkField === "title" ? INK_TITLE_SIZE : INK_BODY_SIZE;
      const y0 = inkField === "title" ? INK_TITLE_Y : afterTitle + INK_BLOCK_GAP;
      const marked = lines.findIndex((line) => line.caret !== null);
      if (marked >= 0) {
        const baseline = y0 + marked * (size + INK_LINE_GAP);
        inkOffset = inkReveal(inkOffset, baseline - size, baseline + INK_LINE_GAP, h, inkExtent);
      }

      inkPinCaret = false;
    }

    inkOffset = inkScroll(inkOffset, 0, inkExtent, h);
    pen.save();
    pen.translate(0, -inkOffset);
    /**
     * Paints one block of laid-out lines, and the caret when this field owns
     * it.
     *
     * `lines` are the laid-out rows. `y0` is the first baseline. `size` is the
     * font size. `weight` is the CSS weight. Returns nothing. Draws each line
     * and, when the caret is showing on that line, a short bar at the caret.
     */
    const drawLines = (lines: typeof titleLines, y0: number, size: number, weight: string): void => {
      pen.font = weight + " " + size + "px " + inkFont;
      pen.fillStyle = "#2a160e";
      let y = y0;
      for (const line of lines) {
        pen.fillText(line.text, INK_PAD_X, y);
        if (showCaret && line.caret !== null) {
          const before = line.text.slice(0, line.caret);
          const x = INK_PAD_X + inkAdvance(before, (sample) => pen.measureText(sample).width);
          pen.fillRect(x, y - size + 6, 2, size);
        }

        y += size + INK_LINE_GAP;
      }
    };

    drawLines(titleLines, INK_TITLE_Y, INK_TITLE_SIZE, "600");
    drawLines(bodyLines, afterTitle + INK_BLOCK_GAP, INK_BODY_SIZE, "400");
    pen.restore();
    inkTex.needsUpdate = true;
  }

  paintInk(true);

  /**
   * A roll and its open sheet, with ribbon, wax, and a hover rim.
   *
   * `id` is the draft id. `title` is the painted title. `index` picks the
   * ribbon colour. `note` defaults to empty and, when present, adds a second
   * seal. Returns the scroll record. Builds the meshes. The roll starts off
   * the shelf until layoutShelf places it.
   */
  function makeScroll(id: string, title: string, index: number, note = ""): ScrollMesh {
    const root = new Group();
    root.userData.kind = "scroll";
    root.userData.id = id;
    const rolled = new Mesh(
      new CylinderGeometry(SCROLL_RADIUS, SCROLL_RADIUS, SCROLL_LENGTH, 12),
      [scrollBody, scrollEnd, scrollEnd],
    );
    // Outer sheet edge: a sliver of a slightly larger, open cylinder along the roll, ending in a thin lip that
    // stands off the roll on the room side.
    const curl = new Mesh(
      new CylinderGeometry(SCROLL_RADIUS + 0.006, SCROLL_RADIUS + 0.006, SCROLL_LENGTH * 0.98, 12, 1, true, 0.3, 1.5),
      scrollLip,
    );
    rolled.add(curl);
    const lip = new Mesh(new BoxGeometry(0.003, SCROLL_LENGTH * 0.98, 0.016), scrollLip);
    lip.position.set(SCROLL_RADIUS + 0.004, 0, 0.012); // just under the seal side's equator, along the roll
    lip.rotation.y = -0.5;
    rolled.add(lip);
    const ribbonIndex = index % ribbonMats.length;
    const ribbon = ribbonMats[ribbonIndex] ?? scrollBody;
    const band = new Mesh(
      new CylinderGeometry(SCROLL_RADIUS + 0.007, SCROLL_RADIUS + 0.007, 0.065, 12, 1, true),
      ribbon,
    );
    band.position.y = RIBBON_AT;
    rolled.add(band);
    for (const side of [-1, 1]) {
      const tail = new Mesh(new BoxGeometry(0.004, 0.014, 0.038), ribbon);
      tail.position.set(SCROLL_RADIUS + 0.01, RIBBON_AT + side * 0.011, 0.03);
      tail.rotation.x = side * 0.25;
      rolled.add(tail);
    }
    const seal = new Mesh(new CylinderGeometry(0.019, 0.021, 0.008, 10), ribbonIndex === 0 ? sealGold : sealRed);
    seal.rotation.z = Math.PI / 2; // disc faces +x (the room)
    seal.position.set(SCROLL_RADIUS + 0.012, RIBBON_AT, 0);
    rolled.add(seal);
    // A tiny blank paper tag on a ribbon tail (subtle detail).
    const tag = new Mesh(new BoxGeometry(0.003, 0.022, 0.03), scrollLip);
    tag.position.set(SCROLL_RADIUS + 0.011, RIBBON_AT + 0.024, 0.05);
    tag.rotation.x = 0.35;
    rolled.add(tag);
    // The visible end is a small disc. This box is the whole roll, so a hover lands anywhere on it.
    // The circle you see is the cap at local +Y. A box down the roll's centre
    // projects to the left of that cap from the shelf stand.
    const hit = new Mesh(
      new BoxGeometry(SCROLL_RADIUS * 2.4, SCROLL_RADIUS * 1.4, SCROLL_RADIUS * 2.4),
      new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hit.position.y = SCROLL_LENGTH / 2 - SCROLL_RADIUS * 0.5;
    hit.name = "scroll-hit";
    rolled.add(hit);
    const rim = new Mesh(
      new TorusGeometry(SCROLL_RADIUS * 1.05, 0.0035, 8, 28),
      new MeshBasicMaterial({ color: HOVER_BORDER_COLORS[0] ?? 0xf2d48a }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = SCROLL_LENGTH / 2 - 0.008;
    rim.visible = false;
    rim.name = "hover-rim";
    rolled.add(rim);
    // Soft contact shadow on the shelf board (hidden while hovered or open). On the root, so it keeps the roll's yaw.
    const shadow = new Mesh(scrollShadowGeometry, scrollShadowMat);
    shadow.name = "shadow";
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -SCROLL_RADIUS + 0.003;
    root.add(shadow);
    const flat = buildLaidScroll(inkMat);
    const waxTop = ravenSealMaterial();
    const wax = new Mesh(new CylinderGeometry(0.05, 0.05, 0.025, 12), [waxMat, waxTop, waxMat]);
    wax.position.y = 0.05;
    wax.visible = false;
    flat.visible = false;
    root.add(rolled, flat, wax);
    if (note.length > 0) {
      const seal = new Mesh(new CylinderGeometry(0.045, 0.045, 0.02, 8), waxMat);
      seal.rotation.z = Math.PI / 2;
      seal.position.set(SCROLL_RADIUS * 0.2, 0, SCROLL_RADIUS * 0.72);
      rolled.add(seal);
    }

    return { id, title, note, root, home: new Vector3(), rolled, flat, wax, place: "shelf", cubby: -1, seat: -1, pop: 0, sealed: false };
  }

  /**
   * Shows the open sheet and hides the roll and the wax.
   *
   * `scroll` is the roll to open. Returns nothing. Clears the sealed flag.
   * When this is the open scroll, also clears the sealed-rest flag. Resets
   * the sheet pose, hides the shelf shadow and hover rim, and yaws the root
   * to the writing desk.
   */
  function showFlat(scroll: ScrollMesh): void {
    scroll.sealed = false;
    if (!openScroll || openScroll === scroll) {
      sealedRest = false;
    }

    scroll.flat.visible = true;
    scroll.rolled.visible = false;
    scroll.wax.visible = false;
    scroll.flat.rotation.set(0, 0, 0);
    scroll.flat.position.set(0, 0, 0);
    scroll.flat.scale.set(1, 1, 1);
    scroll.rolled.position.set(0, 0, 0);
    scroll.wax.scale.set(1, 1, 1);
    scroll.root.rotation.set(0, writing.yaw, 0);
    scroll.rolled.rotation.set(0, 0, 0);
    scroll.rolled.scale.set(1, 1, 1); // drop the shelf's staggered length
    const shadow = scroll.root.getObjectByName("shadow");
    if (shadow) {
      shadow.visible = false;
    }

    const rim = scroll.rolled.getObjectByName("hover-rim");
    if (rim) {
      rim.visible = false;
    }
  }

  /**
   * Shows the flat sheet when writing turns on.
   *
   * `on` is whether writing is active. Returns nothing. Shows the open
   * sheet only when writing is on, the open scroll is on the table, it is
   * not sealed, and no delivery is waiting. Does not hide the sheet when
   * writing turns off.
   */
  function setWriting(on: boolean): void {
    if (on && openScroll && openScroll.place === "table" && !openScroll.sealed && !deliveryWaiting) {
      openScroll.flat.visible = true;
    }
  }

  /**
   * Stores the page text and repaints, keeping the caret in view.
   *
   * `title` and `body` are the page text. `caret` is the caret index.
   * `field` is title or body. `focused` is whether the page has focus.
   * `font` is an optional face and is ignored when empty. Returns nothing.
   * Stores those values, asks the next paint to keep the caret in view, and
   * repaints.
   */
  function setInk(title: string, body: string, caret: number, field: "title" | "body", focused: boolean, font?: string): void {
    inkTitle = title;
    inkBody = body;
    inkCaret = caret;
    inkField = field;
    inkFocused = focused;
    if (font && font.length > 0) {
      inkFont = font;
    }
    inkPinCaret = true;
    paintInk(inkBlink);
  }

  /**
   * Moves the page vertically when the text is taller than the sheet.
   *
   * `delta` is the wheel amount. Returns nothing. Does nothing when the text
   * fits. Otherwise updates the ink offset and repaints.
   */
  function scrollInk(delta: number): void {
    if (inkExtent <= inkCanvas.height) {
      return;
    }

    inkOffset = inkScroll(inkOffset, delta, inkExtent, inkCanvas.height);
    paintInk(inkBlink);
  }

  /**
   * Maps a hit on the page mesh to a title or body caret.
   *
   * `hit` is the ray hit. Returns the field and caret index, or null when the
   * hit is not the page, has no UV, or the page canvas has no drawing
   * context. Does not move the caret.
   */
  function caretOnPage(hit: Intersection): { field: "title" | "body"; index: number } | null {
    const page = hit.object.name === "page" ? hit.object : null;
    const uv = hit.uv;
    const pen = inkDraw;
    if (!page || !uv || !pen) {
      return null;
    }

    /**
     * A text-width function for the caret hit test.
     *
     * `size` is the font size in pixels. `weight` is the CSS weight. Returns a
     * function that measures a sample string. Sets the page canvas font when
     * that function runs.
     */
    const measure = (size: number, weight: string) => (sample: string): number => {
      pen.font = weight + " " + size + "px " + inkFont;
      return pen.measureText(sample).width;
    };
    return inkHit(
      inkTitle,
      inkBody,
      uv.x * inkCanvas.width,
      (1 - uv.y) * inkCanvas.height + inkOffset,
      inkCanvas.width - INK_PAD_X * 2,
      measure(INK_BODY_SIZE, "400"),
      measure(INK_TITLE_SIZE, "600"),
    );
  }

  /**
   * Lays that scroll on the table as a sealed roll, waiting to be opened.
   *
   * `id` is the draft id. Returns nothing. Makes the scroll when it is not
   * already in the list. Lays it sealed, marks the delivery waiting, hides
   * the parcel, shows a catcher on the roll, snaps the visitor to the table,
   * and switches to the table view.
   */
  function placeSealed(id: string): void {
    let scroll = scrolls.find((item) => item.id === id);
    if (!scroll) {
      scroll = makeScroll(id, "", scrolls.length);
      scrolls.push(scroll);
    }

    laySealed(scroll);
    deliveryWaiting = true;
    hideParcel();
    scroll.flat.visible = false;
    scroll.rolled.visible = true;
    scroll.wax.visible = true;
    let catcher = scroll.root.getObjectByName("delivery-catch");
    if (!catcher) {
      catcher = new Mesh(
        new BoxGeometry(0.9, 0.35, 0.55),
        new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      catcher.name = "delivery-catch";
      scroll.root.add(catcher);
    }
    catcher.visible = true;
    standAtTable();
    // The delivery lands already at the table, so the table lens snaps.
    pitch = pitchFor("table");
    camera.fov = fovFor("table");
    camera.updateProjectionMatrix();
    snap = true;
    setView("table");
  }

  /**
   * Lowers the seal knife from above the scroll onto the wax.
   *
   * `high` is the start point above the roll. `low` is the point on the wax.
   * Returns a promise that settles when the blade has reached the wax. Reduced
   * motion jumps the knife to `low`. Moves the seal-knife mesh.
   */
  function lowerKnife(
    high: { x: number; y: number; z: number },
    low: { x: number; y: number; z: number },
  ): Promise<void> {
    if (reducedMotion()) {
      sealKnife.position.set(low.x, low.y, low.z);
      return Promise.resolve();
    }

    const ms = 320;
    const started = performance.now();
    return new Promise((resolve) => {
      /**
       * One frame of the drop.
       *
       * Takes no parameters. Returns nothing. Moves the knife along the drop
       * curve. Stops and resolves when the blade has reached the wax.
       * Otherwise asks for another frame.
       */
      const step = (): void => {
        const k = Math.min(1, (performance.now() - started) / ms);
        const drop = knifeDrop(k);
        sealKnife.position.set(
          high.x + (low.x - high.x) * drop,
          high.y + (low.y - high.y) * drop,
          high.z + (low.z - high.z) * drop,
        );
        if (k < 1) {
          requestAnimationFrame(step);
          return;
        }
        resolve();
      };
      step();
    });
  }

  /**
   * Cuts the wax on the waiting roll and unrolls it into the open sheet.
   *
   * Takes no parameters. Returns a promise that settles when the sheet is
   * open. Does nothing when no delivery is waiting. Marks the hall scripted,
   * shows the knife, hides the wax, unrolls the sheet, and clears the waiting
   * flag.
   */
  async function breakSeal(): Promise<void> {
    if (!deliveryWaiting || !openScroll) {
      return;
    }

    scripted = true;
    const scroll = openScroll;
    try {
      sealKnife.visible = true;
      const high = deskPoint(SCROLL_AT.x, TABLE_TOP + 0.62, SCROLL_AT.z);
      const low = deskPoint(SCROLL_AT.x, TABLE_TOP + 0.2, SCROLL_AT.z);
      sealKnife.position.set(high.x, high.y, high.z);
      await lowerKnife(high, low);
      scroll.wax.visible = false;
      await wait(reducedMotion() ? 0 : 180);
      if (reducedMotion()) {
        showFlat(scroll);
      } else {
        await beginTimed("unroll", 1100);
        showFlat(scroll);
      }
      deliveryWaiting = false;
    } finally {
      sealKnife.visible = false;
      scripted = false;
      refreshPickables();
    }
  }

  /**
   * Walks onto the open sheet, then switches to the page view.
   *
   * Takes no parameters. Returns a promise that settles when the walk ends or
   * a newer move cancels it. Does nothing while a scripted move is running,
   * when the page is already open, or when a sealed roll is resting. The page
   * lens looks almost straight down, so switching early shows the floor.
   * Marks the hall scripted for the walk.
   */
  async function readPage(): Promise<void> {
    if (scripted || view === "page" || sealedRest) {
      return;
    }

    scripted = true;
    const token = ++moveToken;
    try {
      const feet = deskPoint(SCROLL_AT.x, 0, SCROLL_AT.z);
      const pageLook = deskPoint(SCROLL_AT.x, 0, SCROLL_AT.z - 0.2);
      // The page lens looks almost straight down. Switching before the feet
      // arrive would show the floor.
      await beginWalk(feet.x, feet.z, pageLook.x, pageLook.z);
      if (token !== moveToken) {
        return;
      }

      setView("page");
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Leaves the page view and walks back to the table stand.
   *
   * Takes no parameters. Returns a promise that settles when the walk ends or
   * a newer move cancels it. Does nothing while a scripted move is running or
   * when the page is not open. The table lens looks down, so the walk uses
   * the standing lens and that framing waits until the feet arrive. Marks the
   * hall scripted for the walk.
   */
  async function leavePage(): Promise<void> {
    if (scripted || view !== "page") {
      return;
    }

    scripted = true;
    const token = ++moveToken;
    try {
      setView("table");
      // The table lens looks down. The walk back uses the standing lens, and
      // the table framing waits until the feet arrive.
      shot = "stand";
      await walkToTable();
      if (token !== moveToken) {
        return;
      }

      shot = "table";
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Rebuilds what the pointer can hit for the current view.
   *
   * Takes no parameters. Returns nothing. Clears the pickable list and fills
   * it for the current view. While a cubby is being chosen, only the cubby
   * pads are pickable. At the gate, only an open door is pickable. On the
   * page, only the open sheet is pickable. From the interior stand the shelf,
   * the table, and the patio can be clicked. The front door is not a target
   * from inside.
   */
  function refreshPickables(): void {
    pickables.length = 0;
    if (pickingCubby) {
      for (const pad of cubbyPads) {
        pickables.push(pad);
      }
      return;
    }

    if (view === "gate") {
      if (gateOpen) {
        let placed: Object3D | null = null;
        scene.getObjectByName("saved-yard")?.traverse((node) => {
          if (node.userData.swing === true) {
            placed = node;
          }
        });
        pickables.push(placed ?? windowRoot);
      }
      return;
    }

    if (view === "page") {
      if (openScroll && openScroll.place === "table") {
        pickables.push(openScroll.flat);
      }
      return;
    }

    // From the interior stand the shelf, the table, and the patio can be clicked.
    // The front door is not a target from inside. The shelf, the table, and the
    // patio do not offer those walks. Back is the way to the stand.
    const walks = insideWalks(view);
    if (walks.shelf) {
      pickables.push(shelf);
    }

    if (walks.table) {
      pickables.push(table);
    }

    if (walks.patio) {
      pickables.push(windowRoot);
    }

    if (view === "shelf") {
      for (const scroll of scrolls) {
        if (scroll.place === "shelf") {
          pickables.push(scroll.root);
        }
      }
    }

    if (view === "table") {
      for (const coin of coins) {
        pickables.push(coin.mesh);
      }

      pickables.push(mug, raven);
      if (openScroll) {
        pickables.push(openScroll.root);
      } else {
        pickables.push(blank);
      }
    }
  }

  // One roll per cubby, shelf-local. Eye-level cubbies fill first. A chosen cubby keeps its roll.
  const draftSlots = draftSlotPositions(SHELF_FRONT - 0.055);
  const cubbyPads: Mesh[] = [];
  {
    const floors = shelfFloorTops();
    const bays = [...shelfBayRanges()].reverse();
    const innerH = cubbyInnerHeight();
    bays.forEach(([z0, z1], col) => {
      floors.forEach((floorY, row) => {
        const material = new MeshBasicMaterial({
          color: 0xe8c48c,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const pad = new Mesh(new BoxGeometry(0.08, innerH * 0.9, (z1 - z0) * 0.94), material);
        pad.userData.kind = "cubby";
        pad.userData.index = row * SHELF_COLS + col;
        pad.position.set(SHELF_FRONT + 0.02, floorY + innerH / 2, (z0 + z1) / 2);
        // Hidden until a cubby is being chosen, or for the one ray that asks which cubby the pointer is over.
        // Left visible, they sit in front of the shelf and swallow the walk to it.
        pad.visible = false;
        shelf.add(pad);
        cubbyPads.push(pad);
      });
    });
  }

  /**
   * Brightens the cubby pad under the pointer while a shelf slot is being
   * chosen.
   *
   * `index` is the cubby under the pointer, or -1 when none is. Returns
   * nothing. Sets each pad's opacity. Pads that are not basic materials are
   * skipped.
   */
  function paintCubbyHover(index: number): void {
    for (const pad of cubbyPads) {
      const material = pad.material;
      if (!(material instanceof MeshBasicMaterial)) {
        continue;
      }

      material.opacity = pad.userData.index === index ? 0.55 : 0.22;
    }
  }

  /**
   * Shows or hides the cubby pads used to pick a shelf slot.
   *
   * `on` is whether a cubby is being chosen. Returns nothing. Sets the
   * picking flag, shows or hides the pads, refreshes what the pointer can
   * hit, and tells the desk the view is unchanged so the choice panel can
   * update.
   */
  function showCubbyChoice(on: boolean): void {
    pickingCubby = on;
    for (const pad of cubbyPads) {
      pad.visible = on;
      const material = pad.material;
      if (material instanceof MeshBasicMaterial) {
        material.opacity = on ? 0.22 : 0;
      }
    }

    refreshPickables();
    hooks.onView(view);
  }

  /**
   * Cubby and seat of every roll that is already on the shelf.
   *
   * Takes no parameters. Returns those seats. Rolls with no cubby or seat are
   * left out. Does not move any roll.
   */
  function takenSeats(): { cubby: number; seat: number }[] {
    return scrolls
      .filter((scroll) => scroll.place === "shelf" && scroll.cubby >= 0 && scroll.seat >= 0)
      .map((scroll) => ({ cubby: scroll.cubby, seat: scroll.seat }));
  }

  /**
   * Gives each shelved roll a free cubby and seat, then poses it in that slot.
   *
   * Takes no parameters. Returns nothing. Keeps a chosen cubby when its seat
   * is still free. Fills remaining rolls from the next open seat. A roll with
   * no seat is hidden. Poses each placed roll, yaws it a little from its id,
   * and parents it to the shelf.
   */
  function layoutShelf(): void {
    const shelved = scrolls.filter((scroll) => scroll.place === "shelf");
    const taken: { cubby: number; seat: number }[] = [];
    for (const scroll of shelved) {
      // A chosen cubby keeps its roll when that seat is still free.
      if (scroll.cubby < 0) {
        continue;
      }

      if (scroll.seat < 0) {
        scroll.seat = nextSeatIn(scroll.cubby, taken);
      }

      if (scroll.seat >= 0 && !taken.some((item) => item.cubby === scroll.cubby && item.seat === scroll.seat)) {
        taken.push({ cubby: scroll.cubby, seat: scroll.seat });
      } else {
        scroll.cubby = -1;
        scroll.seat = -1;
      }
    }

    for (const scroll of shelved) {
      if (scroll.cubby >= 0) {
        continue;
      }

      const free = nextOpenSeat(taken);
      if (!free) {
        scroll.root.visible = false;
        continue;
      }

      scroll.cubby = free.cubby;
      scroll.seat = free.seat;
      taken.push(free);
    }

    for (const scroll of shelved) {
      const slot = draftSlots.find((item) => item.cubby === scroll.cubby && item.seat === scroll.seat);
      if (!slot) {
        scroll.root.visible = false;
        continue;
      }

      const rim = scroll.rolled.getObjectByName("hover-rim");
      if (rim instanceof Mesh) {
        const material = rim.material;
        if (material instanceof MeshBasicMaterial) {
          material.color.setHex(hoverBorderColor(scroll.seat));
        }
      }

      scroll.root.visible = true;
      scroll.home.set(slot.x, slot.y, slot.z);
      if (scroll.root.parent !== shelf) {
        shelf.add(scroll.root);
      }

      scroll.root.position.copy(scroll.home);
      scroll.root.rotation.set(0, 0, 0);
      // End faces the room. The cylinder's long axis is local +Y; a -90° roll turns it
      // onto local +X, out of the shelf. Hover still slides that end toward the room.
      let hash = 0;
      for (const ch of scroll.id) {
        hash = (hash * 31 + ch.charCodeAt(0)) | 0;
      }
      const yaw = ((hash & 255) / 255 - 0.5) * 0.06;
      scroll.root.rotation.set(0, yaw, 0);
      scroll.rolled.rotation.set(0, 0, -Math.PI / 2);
      scroll.rolled.scale.set(1, 0.9 + (((hash >> 8) & 255) / 255) * 0.2, 1); // staggered lengths
      scroll.rolled.visible = true;
      scroll.flat.visible = false;
      scroll.wax.visible = false;
    }
  }

  /**
   * Parents the scroll to the scene, opens it flat at the table spot, and
   * hides the blank page.
   *
   * `scroll` is the roll to open. Returns nothing. Moves it to the writing
   * desk, marks it as the open scroll, and hides the blank.
   */
  function putOnTable(scroll: ScrollMesh): void {
    scene.attach(scroll.root);
    scroll.place = "table";
    const spot = deskPoint(SCROLL_AT.x, SCROLL_AT.y, SCROLL_AT.z);
    scroll.root.position.set(spot.x, spot.y, spot.z);
    showFlat(scroll);
    openScroll = scroll;
    blank.visible = false;
  }

  /**
   * Shows the blank page only at the table, and only when no scroll is sitting
   * there.
   *
   * Takes no parameters. Returns nothing. The blank is visible at the table
   * or the page when no scroll is on the table. Otherwise it is hidden.
   */
  function syncBlank(): void {
    const atTable = view === "table" || view === "page";
    blank.visible = atTable && !scrolls.some((scroll) => scroll.place === "table");
  }

  /**
   * Walks up from a hit to the first object that carries a kind.
   *
   * `object` is the hit mesh, or null. Returns the kind, id, and index. A
   * missing kind yields an empty kind, an empty id, and index -1. Does not
   * change the scene.
   */
  function findKind(object: Object3D | null): { kind: string; id: string; index: number } {
    let current = object;
    while (current) {
      const kind = current.userData.kind;
      if (typeof kind === "string") {
        const id = typeof current.userData.id === "string" ? current.userData.id : "";
        const index = typeof current.userData.index === "number" ? current.userData.index : -1;
        return { kind, id, index };
      }

      current = current.parent;
    }

    return { kind: "", id: "", index: -1 };
  }

  /**
   * Casts a ray from the pointer through the current pickables.
   *
   * `event` is the pointer event. Returns the nearest hit, or null when the
   * canvas is too small or the ray hits nothing. Does not handle the click.
   */
  function pick(event: MouseEvent): Intersection | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) {
      return null;
    }

    ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pickables, true);
    return hits[0] ?? null;
  }

  /**
   * Clears the job if it is still current, and resolves its promise.
   *
   * `current` is the job that just ended. Returns nothing. A job that is no
   * longer current is left alone, so a replaced walk does not clear the new
   * one. Otherwise clears the job and resolves its waiter.
   */
  function finish(current: Job): void {
    if (job !== current) {
      return;
    }

    job = null;
    current.resolve();
  }

  /**
   * Tells the desk to stop the cricket bed, once.
   *
   * Takes no parameters. Returns nothing. Does nothing when the bed is
   * already off. Otherwise clears the cricket flag and calls the desk hook.
   */
  function stopCrickets(): void {
    if (!crickets) {
      return;
    }

    crickets = false;
    hooks.onCrickets(false);
  }

  /**
   * Tells the desk to start the cricket bed, once.
   *
   * Takes no parameters. Returns nothing. Does nothing when the bed is
   * already on. Otherwise sets the cricket flag and calls the desk hook.
   */
  function startCrickets(): void {
    if (crickets) {
      return;
    }

    crickets = true;
    hooks.onCrickets(true);
  }

  /**
   * Walks the stance to a floor point along a path that bows around the chair,
   * then turns to look at the target.
   *
   * `toX` and `toZ` are the destination. `lookX` and `lookZ` are the look
   * point. `pace` is milliseconds per metre and defaults to 520. Returns a
   * promise that settles when the walk ends or a newer walk replaces it. A
   * walk already running is resolved so its waiter does not hang. Reduced
   * motion, or a path shorter than 8 cm, snaps to the destination.
   */
  function beginWalk(toX: number, toZ: number, lookX: number, lookZ: number, pace = 520): Promise<void> {
    return new Promise((resolve) => {
      if (job?.kind === "walk") {
        // A newer walk replaces this one. Resolve the old waiter so it does
        // not hang.
        const previous = job;
        job = null;
        previous.resolve();
      }

      const fromX = stance.position.x;
      const fromZ = stance.position.z;
      const via = walkVia(fromX, fromZ, toX, toZ);
      let dist = 0; // along the (possibly bowed) path, so a detour keeps the walking pace
      for (let i = 1, px = fromX, pz = fromZ; i <= 16; i += 1) {
        const t = i / 16;
        const x = (1 - t) * (1 - t) * fromX + 2 * t * (1 - t) * via.x + t * t * toX;
        const z = (1 - t) * (1 - t) * fromZ + 2 * t * (1 - t) * via.z + t * t * toZ;
        dist += Math.hypot(x - px, z - pz);
        px = x;
        pz = z;
      }
      const cap = pace < 400 ? 4600 : 1800;
      // A short hop, or reduced motion, snaps. Otherwise the duration follows
      // the path length, with a floor so a tiny step still reads as a walk.
      const ms = reducedMotion() || dist < 0.08 ? 0 : Math.min(cap, Math.max(480, dist * pace));
      if (ms === 0) {
        stance.position.set(toX, 0, toZ);
        stance.rotation.y = yawToFace({ x: toX, z: toZ }, { x: lookX, z: lookZ });
        resolve();
        return;
      }

      job = {
        kind: "walk",
        fromX,
        fromZ,
        toX,
        toZ,
        viaX: via.x,
        viaZ: via.z,
        lookX,
        lookZ,
        start: performance.now(),
        ms,
        resolve,
      };
    });
  }

  /**
   * Runs a timed pose and resolves when it finishes.
   *
   * `kind` is seal, unroll, drink, arrive, or send. `ms` is the duration.
   * Returns a promise that settles when the pose ends. Reduced motion uses a
   * zero duration. A zero duration applies the end state immediately. Waiting
   * on a frame for a zero-length move stuck the porch button when the page
   * was not painting.
   */
  function beginTimed(kind: TimedJob["kind"], ms: number): Promise<void> {
    const duration = reducedMotion() ? 0 : ms;
    // A zero-length move snaps to the end. Waiting on a frame here stuck the porch button when the
    // page was not painting (a second library sitting behind the one you are using).
    if (duration <= 0) {
      applyTimed({ kind, start: performance.now(), ms: 0, /** Completes at once. The zero-length pose has no waiter. */ resolve() {} }, 1);
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      job = { kind, start: performance.now(), ms: duration, resolve };
    });
  }

  // Walks are straight unless the line passes within WALK_CLEAR of the chair; then they bow outwards (away from the
  // table) round it on a quadratic Bezier, so the camera never glides through the chair.
  // Tuning: WALK_CLEAR = metres kept between the walker and the chair's centre.
  const WALK_CLEAR = 0.75;
  /**
   * The Bezier control point for a walk.
   *
   * `fromX`, `fromZ`, `toX`, and `toZ` are the walk ends. Returns the control
   * point. A short walk, or a line that already clears the chair, uses the
   * midpoint. Otherwise the point bows away from the table until the path
   * clears the chair, or falls back to the midpoint. Does not move the
   * stance.
   */
  function walkVia(fromX: number, fromZ: number, toX: number, toZ: number): XZ {
    const mid = { x: (fromX + toX) / 2, z: (fromZ + toZ) / 2 };
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const len = Math.hypot(dx, dz);
    if (len < 0.3) {
      return mid;
    }

    /**
     * The closest the bowed path comes to the chair.
     *
     * `via` is the Bezier control point. Returns the smallest distance from
     * the sampled path to the chair centre. Does not move the stance.
     */
    const clearance = (via: XZ): number => {
      let least = Infinity;
      for (let i = 0; i <= 40; i += 1) {
        const t = i / 40;
        const x = (1 - t) * (1 - t) * fromX + 2 * t * (1 - t) * via.x + t * t * toX;
        const z = (1 - t) * (1 - t) * fromZ + 2 * t * (1 - t) * via.z + t * t * toZ;
        const chairAt = deskPoint(CHAIR_SPOT.x, 0, CHAIR_SPOT.z);
        least = Math.min(least, Math.hypot(x - chairAt.x, z - chairAt.z));
      }

      return least;
    };
    if (clearance(mid) >= WALK_CLEAR) {
      return mid;
    }

    // Bow sideways, on the side of the walk line away from the table centre.
    let nx = -dz / len;
    let nz = dx / len;
    const desk = deskPoint(tableCenter.x, 0, tableCenter.z);
    if (nx * (mid.x - desk.x) + nz * (mid.z - desk.z) < 0) {
      nx = -nx;
      nz = -nz;
    }

    for (let bow = 0.1; bow <= 3; bow += 0.1) {
      const via = { x: mid.x + nx * bow, z: mid.z + nz * bow };
      if (clearance(via) >= WALK_CLEAR) {
        return via;
      }
    }

    return mid;
  }

  /**
   * Places the stance along the walk curve and turns from the travel heading
   * toward the look point.
   *
   * `current` is the walk job. `k` runs from 0 to 1. Returns nothing. Moves
   * the stance on the curve. Faces along the curve, then turns to the look
   * point over the last third of the walk. A walk that does not move faces
   * the look point at once.
   */
  function stepWalk(current: WalkJob, k: number): void {
    const a = (1 - k) * (1 - k);
    const b = 2 * k * (1 - k);
    const c = k * k;
    const x = a * current.fromX + b * current.viaX + c * current.toX;
    const z = a * current.fromZ + b * current.viaZ + c * current.toZ;
    stance.position.set(x, 0, z);
    // Face along the curve (its tangent), then turn to the look point near the end.
    const tx = 2 * (1 - k) * (current.viaX - current.fromX) + 2 * k * (current.toX - current.viaX);
    const tz = 2 * (1 - k) * (current.viaZ - current.fromZ) + 2 * k * (current.toZ - current.viaZ);
    const travel = yawToFace({ x, z }, { x: x + tx, z: z + tz });
    const end = yawToFace({ x: current.toX, z: current.toZ }, { x: current.lookX, z: current.lookZ });
    const moving = Math.hypot(current.toX - current.fromX, current.toZ - current.fromZ) > 0.001;
    const turn = moving ? smoothstep((k - 0.68) / 0.32) : 1;
    stance.rotation.y = blendAngle(travel, end, turn);
  }

  /**
   * Turns the head from one yaw to another.
   *
   * `current` is the turn job. `k` runs from 0 to 1 and eases in and out,
   * taking the short way around. Returns nothing. Sets the stance yaw. Does
   * not move the feet.
   */
  function stepTurn(current: TurnJob, k: number): void {
    stance.rotation.y = blendAngle(current.fromYaw, current.toYaw, smoothstep(k));
  }

  /**
   * Poses the open scroll as it unrolls.
   *
   * `k` runs from 0 to 1. Returns nothing. Does nothing when no scroll is
   * open. Shows and scales the sheet, and slides the remaining tube, from the
   * unroll pose.
   */
  function applyUnroll(k: number): void {
    if (!openScroll) {
      return;
    }

    const pose = sealUnrollPose(k);
    openScroll.flat.visible = pose.sheetVisible;
    openScroll.flat.rotation.set(0, 0, 0);
    openScroll.flat.scale.set(1, 1, pose.sheetScale);
    openScroll.flat.position.z = pose.sheetShift * SCROLL_DEPTH;
    openScroll.rolled.visible = pose.tubeVisible;
    openScroll.rolled.scale.set(1, 1, 1);
    openScroll.rolled.rotation.z = Math.PI / 2;
    openScroll.rolled.position.z = pose.tubeAlong * SCROLL_DEPTH;
  }

  /**
   * Presses the stamp and rolls the sheet up.
   *
   * `k` runs from 0 to 1. Returns nothing. Shows the stamp and lowers it onto
   * the page. Rolls the open scroll when one is open, and grows the wax after
   * the press is past halfway.
   */
  function applySeal(k: number): void {
    pressStamp.visible = true;
    const press = sealPress(k);
    const spot = deskPoint(SCROLL_AT.x, TABLE_TOP, SCROLL_AT.z);
    const atX = openScroll ? openScroll.root.position.x : spot.x;
    const atZ = openScroll ? openScroll.root.position.z : spot.z;
    pressStamp.position.set(atX, spot.y + 0.46 - press * 0.34, atZ);
    if (!openScroll) {
      return;
    }

    const pose = sealRollPose(k);
    openScroll.flat.visible = pose.sheetVisible;
    openScroll.flat.rotation.set(0, 0, 0);
    openScroll.flat.scale.set(1, 1, pose.sheetScale);
    openScroll.flat.position.z = pose.sheetShift * SCROLL_DEPTH;
    openScroll.rolled.visible = pose.tubeVisible;
    openScroll.rolled.scale.set(1, 1, 1);
    openScroll.rolled.rotation.z = Math.PI / 2;
    openScroll.rolled.position.z = pose.tubeAlong * SCROLL_DEPTH;
    openScroll.wax.visible = k > 0.55;
    const waxScale = k > 0.55 ? Math.min(1, (k - 0.55) / 0.25) : 0.01;
    openScroll.wax.scale.setScalar(waxScale);
  }

  /**
   * Slides the raven from one point to another and yaws it along that line.
   *
   * `from` and `to` are the flight ends, including height. `k` runs from 0 to
   * 1. Returns nothing. Sets the raven position and yaw. Does not flap the
   * wings.
   */
  function moveBird(from: XZ & { y: number }, to: XZ & { y: number }, k: number): void {
    raven.position.set(
      from.x + (to.x - from.x) * k,
      from.y + (to.y - from.y) * k,
      from.z + (to.z - from.z) * k,
    );
    raven.rotation.y = yawToFace(from, to);
  }

  /**
   * Puts the raven back on its perch, facing into the room.
   *
   * Takes no parameters. Returns nothing. Places the raven on the perch at
   * the writing desk and yaws it toward the room.
   */
  function perchRaven(): void {
    const home = deskPoint(RAVEN_HOME.x, RAVEN_HOME.y, RAVEN_HOME.z);
    const look = deskPoint(0, 0, 2);
    raven.position.set(home.x, home.y, home.z);
    raven.rotation.y = yawToFace(home, look);
  }

  /**
   * Starts a short flap and the pet lean, and tells the desk the wing was
   * clicked.
   *
   * Takes no parameters. Returns nothing. Sets the flap and pet end times.
   * Reduced motion uses a shorter beat. Calls the wing hook.
   */
  function flapWings(): void {
    const now = performance.now();
    flapUntil = now + (reducedMotion() ? 80 : 900);
    petUntil = now + (reducedMotion() ? 120 : 1100);
    hooks.onWing();
  }

  /**
   * Hides the parcel the raven carries in.
   *
   * Takes no parameters. Returns nothing. Hides the parcel mesh. If a flight
   * parented it elsewhere, puts it back on the scene.
   */
  function hideParcel(): void {
    parcel.visible = false;
    if (parcel.parent !== scene) {
      scene.add(parcel);
    }
  }

  /**
   * Holds the raven outside while the doors open, then flies it to the table
   * and on to the perch.
   *
   * `k` runs from 0 to 1. Returns nothing. Hides the parcel, moves the raven
   * along the arrival path, and turns the visitor to follow it. Pitches the
   * gaze toward the raven so the flight stays in frame. The visitor does not
   * walk.
   */
  function applyArrive(k: number): void {
    const drop = deskPoint(0.05, TABLE_TOP + 0.2, 0.02);
    hideParcel();
    // Hold outside the doors while they open, then fly in through the opening.
    if (k < 0.28) {
      moveBird(OUTSIDE, OUTSIDE, 0);
    } else if (k < 0.72) {
      moveBird(OUTSIDE, drop, smoothstep((k - 0.28) / 0.44));
    } else {
      moveBird(drop, RAVEN_HOME, smoothstep((k - 0.72) / 0.28));
    }

    const dx = raven.position.x - stance.position.x;
    const dz = raven.position.z - stance.position.z;
    if (dx * dx + dz * dz > 0.25) {
      stance.rotation.y = yawToFace(
        { x: stance.position.x, z: stance.position.z },
        { x: raven.position.x, z: raven.position.z },
      );
    }

    // Pitch toward the raven so the flight stays in frame. The visitor does not walk.
    const flat = Math.hypot(dx, dz);
    const rise = raven.position.y - 1.55;
    gazePitch = flat < 0.35 ? 0.85 : Math.max(-0.55, Math.min(0.9, -Math.atan2(rise, flat)));
  }

  /**
   * Parents the open scroll to the raven as a sealed roll in its feet.
   *
   * Takes no parameters. Returns nothing. Does nothing when no scroll is open
   * or the raven already holds it. Hides the sheet, shows the roll and wax,
   * and attaches the root to the raven.
   */
  function takeScroll(): void {
    if (!openScroll || openScroll.root.parent === raven) {
      return;
    }

    raven.attach(openScroll.root);
    openScroll.root.position.set(0, -0.2, 0.04);
    openScroll.root.rotation.set(0, 0, 0);
    openScroll.flat.visible = false;
    openScroll.rolled.visible = true;
    openScroll.wax.visible = true;
    openScroll.rolled.rotation.z = Math.PI / 2;
  }

  /**
   * Sets the scroll on the table as a sealed roll and marks it sealed.
   *
   * `scroll` is the roll to lay down. Returns nothing. Parents it to the
   * scene, places it on the writing desk, hides the sheet, shows the roll and
   * wax, marks it as the open scroll, and hides the blank.
   */
  function laySealed(scroll: ScrollMesh): void {
    scene.attach(scroll.root);
    scroll.sealed = true;
    sealedRest = true;
    scroll.place = "table";
    const spot = deskPoint(SCROLL_AT.x, SCROLL_AT.y, SCROLL_AT.z);
    scroll.root.position.set(spot.x, spot.y, spot.z);
    scroll.root.rotation.set(0, writing.yaw, 0);
    scroll.flat.visible = false;
    scroll.flat.rotation.set(0, 0, 0);
    scroll.flat.position.set(0, 0, 0);
    scroll.flat.scale.set(1, 1, 1);
    scroll.rolled.visible = true;
    scroll.rolled.position.set(0, 0, 0);
    scroll.rolled.scale.set(1, 1, 1);
    scroll.wax.visible = true;
    scroll.rolled.rotation.set(0, 0, Math.PI / 2);
    openScroll = scroll;
    blank.visible = false;
  }

  /**
   * Flies the raven in, takes the sealed scroll, and carries it out the doors.
   *
   * `k` runs from 0 to 1. Returns nothing. Moves the raven along the send
   * path, takes the scroll at the table, and opens the glass when the raven
   * looks up. Keeps the visitor at the table looking at the raven, and
   * pitches the gaze so the flight stays in frame.
   */
  function applySend(k: number): void {
    const pose = sendPose(k);
    const land = deskPoint(SCROLL_AT.x + 0.02, TABLE_TOP + 0.48, SCROLL_AT.z - 0.02);
    const approach = { x: ROOM.east + 0.85, y: 1.9, z: WINDOW_Z };
    const away = { x: windowStand.x + 1.4, y: 2.25, z: WINDOW_Z - 0.35 };
    flapUntil = performance.now() + 200;
    if (pose.lookUp > 0.9) {
      windowGoal = 1;
    }

    if (pose.lookUp < 0.98) {
      moveBird(approach, land, pose.lookUp);
    } else if (pose.follow < 0.04) {
      moveBird(land, land, 1);
      takeScroll();
    } else {
      takeScroll();
      moveBird(land, away, pose.follow);
    }

    // Stay at the table and look at the raven for the whole flight.
    const stand = deskPoint(tableStand.x, 0, tableStand.z);
    stance.position.set(stand.x, 0, stand.z);
    stance.rotation.y = yawToFace(stand, { x: raven.position.x, z: raven.position.z });
    const flat = Math.hypot(raven.position.x - stand.x, raven.position.z - stand.z);
    const rise = raven.position.y - 1.55;
    gazePitch = flat < 0.35 ? 0.85 : Math.max(-0.55, Math.min(0.9, -Math.atan2(rise, flat)));
  }

  /**
   * Steps a seal, unroll, send, or arrival pose.
   *
   * `current` is the timed job. `k` runs from 0 to 1. Returns nothing. Calls
   * the pose for that kind. A drink job has no pose here; the mug is stepped
   * in the render loop.
   */
  function applyTimed(current: TimedJob, k: number): void {
    if (current.kind === "seal") {
      applySeal(k);
      return;
    }

    if (current.kind === "unroll") {
      applyUnroll(k);
      return;
    }

    if (current.kind === "send") {
      applySend(k);
      return;
    }

    if (current.kind === "arrive") {
      applyArrive(k);
    }
  }

  /**
   * Advances the current walk or timed pose and finishes it at the end.
   *
   * `now` is the frame time. Returns nothing. Does nothing when no job is
   * running. Walks, seals, and unrolls ease with a smoothstep. Turns use the
   * raw clock. At the end, finishes the job and resolves its waiter.
   */
  function updateJob(now: number): void {
    const current = job;
    if (!current) {
      return;
    }

    const raw = current.ms <= 0 ? 1 : Math.min(1, (now - current.start) / current.ms);
    // Walks, seals, and unrolls ease in and out. Turns and the other poses
    // already ease inside their own step.
    const k = current.kind === "walk" || current.kind === "seal" || current.kind === "unroll" ? smoothstep(raw) : raw;
    if (current.kind === "walk") {
      stepWalk(current, k);
    } else if (current.kind === "turn") {
      stepTurn(current, raw);
    } else {
      applyTimed(current, k);
    }

    if (k >= 1) {
      finish(current);
    }
  }

  /**
   * Tumbles any coin that is mid-flip, then settles it and tells the desk.
   *
   * `now` is the frame time. Returns nothing. Coins that are not flipping are
   * left alone. A finished flip returns the coin to its home pose and calls
   * the coin hook.
   */
  function updateCoins(now: number): void {
    for (const coin of coins) {
      if (coin.flipMs <= 0) {
        continue;
      }

      const k = Math.min(1, (now - coin.flipStart) / coin.flipMs);
      const pose = coinFlip(k, (coin.index % 2) * 0.4);
      coin.mesh.position.set(coin.home.x, coin.home.y + pose.height, coin.home.z);
      coin.mesh.rotation.set(pose.x, pose.y, pose.z);
      if (k < 1) {
        continue;
      }

      coin.mesh.position.copy(coin.home);
      coin.mesh.rotation.set(0, (coin.index % 2) * 0.4, 0);
      coin.flipMs = 0;
      hooks.onCoin();
    }
  }

  /**
   * Eases the hovered shelf roll out of its cubby and back.
   *
   * `dt` is the frame time in seconds. Returns nothing. The clock runs
   * straight, and the roll eases so it does not pop or drop with a jerk.
   * Moves each shelf roll, hides its shadow while it is out, and shows the
   * hover rim once it has lifted.
   */
  function updateScrollPop(dt: number): void {
    const step = dt / HOVER_POP_S;
    for (const scroll of scrolls) {
      if (scroll.place !== "shelf") {
        continue;
      }

      const goal = scroll.id === hoverId ? 1 : 0;
      scroll.pop = goal > scroll.pop ? Math.min(goal, scroll.pop + step) : Math.max(goal, scroll.pop - step);
      const shown = hoverPop(scroll.pop);
      scroll.root.position.set(
        scroll.home.x + shown * HOVER_OUT,
        scroll.home.y + shown * HOVER_LIFT,
        scroll.home.z,
      );
      const shadow = scroll.root.getObjectByName("shadow");
      if (shadow) {
        shadow.visible = scroll.pop < 0.08;
      }

      const rim = scroll.rolled.getObjectByName("hover-rim");
      if (rim) {
        rim.visible = scroll.pop > 0.2;
      }
    }
  }

  /**
   * Projects a world point to stage pixels.
   *
   * `point` is the world point. Returns the stage pixel, or null when the
   * point is behind the camera. Does not move the camera.
   */
  function project(point: Vector3): { left: number; top: number } | null {
    scratch.copy(point);
    scratch.project(camera);
    if (scratch.z > 1) {
      return null;
    }

    const view = canvas.getBoundingClientRect();
    const host = stage.getBoundingClientRect();
    const x = (scratch.x * 0.5 + 0.5) * view.width;
    const y = (-scratch.y * 0.5 + 0.5) * view.height;
    return { left: view.left - host.left + x, top: view.top - host.top + y };
  }

  /**
   * Places the shelf tooltip over the hovered roll, or hides it.
   *
   * Takes no parameters. Returns nothing. Hides the tip when no shelf roll is
   * hovered or the roll is behind the camera. Otherwise writes the clipped
   * title, and the note when there is one, and places the tip just above the
   * lifted roll.
   */
  function updateTip(): void {
    const scroll = scrolls.find((item) => item.id === hoverId && item.place === "shelf");
    if (!scroll) {
      tip.hidden = true;
      return;
    }

    scroll.root.getWorldPosition(scratch);
    scratch.y += 0.07; // just above the lifted roll, inside its own cubby (rolls lie along the shelf now)
    const at = project(scratch);
    if (!at) {
      tip.hidden = true;
      return;
    }

    tip.hidden = false;
    const name = clipTitle(scroll.title);
    const explaining = scroll.note.length > 0;
    tip.classList.toggle("is-note", explaining);
    tip.textContent = explaining ? name + "\n" + scroll.note : name;
    tip.style.left = at.left.toFixed(1) + "px";
    tip.style.top = at.top.toFixed(1) + "px";
  }

  /**
   * Eases pitch, eye height, field of view, and the walk sway toward the
   * current shot.
   *
   * `dt` is the frame time in seconds. `time` is the clock in seconds.
   * Returns nothing. A snap or reduced motion jumps to the shot. The table,
   * page, and overhead eyes rise with the writing desk. A flying establish
   * shot holds a low eye. Walk sway runs only during a walk. The shelf shot
   * dollies back. After a drink the camera rolls a little. Clears the snap
   * flag at the end.
   */
  function frameEyes(dt: number, time: number): void {
    const want = gazePitch ?? pitchFor(shot);
    const atDesk = shot === "table" || shot === "page" || shot === "overhead";
    const wantEye = eyeFor(shot) + (atDesk ? writing.y : 0);
    const wantFov = fovFor(shot);
    const lag = snap || reducedMotion() ? 1 : 1 - Math.exp(-dt / 0.16);
    pitch += (want - pitch) * lag;
    if (snap || reducedMotion()) {
      pitch = want;
    }

    const speed = Math.hypot(stance.position.x - gazeX, stance.position.z - gazeZ) / Math.max(dt, 0.001);
    gazeX = stance.position.x;
    gazeZ = stance.position.z;
    const flying = shot === "establish" && stance.position.y > 1 && !reducedMotion();
    if (flying) {
      gaze = { eye: 0.12, sway: 0, roll: 0, gait: 0, phase: gaze.phase };
      neck.position.set(0, 0.12, 0);
    } else {
      const walking = job?.kind === "walk" && !reducedMotion() && !entrySteady;
      gaze = stepGaze(gaze, stance.position.y, wantEye, walking ? speed : 0, dt, snap || reducedMotion());
      neck.position.y = gaze.eye;
      neck.position.x = gaze.sway;
    }
    const wantBack = backFor(shot);
    neck.position.z = snap || reducedMotion() ? wantBack : neck.position.z + (wantBack - neck.position.z) * lag;
    // pitch > 0 looks down. three.js rotation.x > 0 tilts the view up, hence the minus. Roll is the walk sway.
    neck.rotation.set(-pitch, 0, entrySteady ? 0 : gaze.roll);
    if (Math.abs(camera.fov - wantFov) > 0.05) {
      camera.fov += (wantFov - camera.fov) * lag;
      if (snap || reducedMotion()) {
        camera.fov = wantFov;
      }

      camera.updateProjectionMatrix();
    }

    const swimming = performance.now() < drunkUntil && !reducedMotion();
    camera.rotation.set(0, 0, swimming ? Math.sin(time * 1.15) * 0.03 : 0);
    stance.updateMatrixWorld(true);
    snap = false;
  }

  /**
   * Stores the view, picks its shot, and tells the desk.
   *
   * `next` is the view to enter. Returns nothing. Maps the view onto a camera
   * shot. An open, unsealed scroll on the table is shown flat. Syncs the
   * blank page, rebuilds what the pointer can hit, and calls the view hook.
   */
  function setView(next: HallView): void {
    view = next;
    // Each stance has its own lens. The interior stand uses the stand shot;
    // the porch uses the window shot.
    if (next === "gate") {
      shot = "gate";
    } else if (next === "start") {
      shot = "stand";
    } else if (next === "shelf") {
      shot = "shelf";
    } else if (next === "table") {
      shot = "table";
    } else if (next === "page") {
      shot = "page";
    } else {
      shot = "window";
    }

    if (openScroll && openScroll.place === "table" && !sealedRest) {
      showFlat(openScroll);
    }

    syncBlank();
    refreshPickables();
    hooks.onView(next);
  }

  /**
   * Starts a coin flip, or settles it at once when motion is reduced.
   *
   * `coin` is the coin to flip. Returns nothing. A coin already flipping is
   * left alone. Parents the coin to the scene if a flip took it. Reduced
   * motion settles the coin and calls the coin hook at once. Otherwise starts
   * the flip clock.
   */
  function flipCoin(coin: Coin): void {
    if (coin.flipMs > 0) {
      return;
    }

    if (coin.mesh.parent !== scene) {
      scene.attach(coin.mesh);
    }

    const ms = reducedMotion() ? 0 : 860;
    if (ms === 0) {
      coin.mesh.position.copy(coin.home);
      coin.mesh.rotation.set(0, (coin.index % 2) * 0.4, 0);
      hooks.onCoin();
      return;
    }

    coin.flipStart = performance.now();
    coin.flipMs = ms;
  }

  /**
   * Starts a sip from the mug.
   *
   * Takes no parameters. Returns nothing. A second call while one is in
   * progress does nothing. Records the start time. Reduced motion marks the
   * sip as already taken and calls the sip hook at once. The mug itself is
   * moved in the render loop.
   */
  function drink(): void {
    if (drinkBegan !== 0) {
      return;
    }

    drinkBegan = performance.now();
    drinkSipped = reducedMotion();
    if (reducedMotion()) {
      hooks.onSip();
    }
  }

  /**
   * If the stance is outside the front or the side doors, walks it back to the
   * interior stand.
   *
   * `token` is the move token for this walk. Returns false when a newer move
   * cancelled it, otherwise true. The gate lens looks up and the window lens
   * frames the valley, so both walks in use the standing lens. Shuts the
   * glass when coming in from the side.
   */
  async function enterHallIfNeeded(token: number): Promise<boolean> {
    const frontOutside = stance.position.z > ROOM.front + 0.2;
    if (frontOutside) {
      // The gate lens looks up at the gable. The walk inside uses the standing lens.
      shot = "stand";
      gazePitch = null;
      await beginWalk(frontThreshold.x, frontThreshold.z, restPoint.x, restPoint.z);
      if (token !== moveToken) {
        return false;
      }
      await beginWalk(restPoint.x, restPoint.z, standLook.x, standLook.z);
      if (token !== moveToken) {
        return false;
      }
    }

    const sideOutside = stance.position.x > ROOM.east - 0.2;
    if (!sideOutside) {
      return true;
    }

    windowGoal = 0;
    // The window lens frames the valley. The walk inside uses the standing lens.
    shot = "stand";
    gazePitch = null;
    await beginWalk(doorThreshold.x, doorThreshold.z, restPoint.x, restPoint.z);
    return token === moveToken;
  }

  /**
   * Comes inside if needed, shuts the glass doors, and walks to the shelf
   * stand.
   *
   * Takes no parameters. Returns a promise that settles when the walk ends or
   * a newer move cancels it. Does nothing while a scripted move is running.
   * The shelf lens is wide and pulled back to frame the rack, so the walk
   * uses the standing lens and that framing waits until the feet arrive.
   * Marks the hall scripted, stops the crickets, and switches to the shelf
   * view on arrival.
   */
  async function goShelf(): Promise<void> {
    if (scripted) {
      return;
    }

    const token = ++moveToken;
    scripted = true;
    try {
      stopCrickets();
      if (!(await enterHallIfNeeded(token))) {
        return;
      }
      windowGoal = 0;
      // The shelf lens is wide and pulled back. The walk uses the standing
      // lens, and that framing waits until the feet arrive.
      shot = "stand";
      await beginWalk(shelfStand.x, shelfStand.z, shelfLook.x, shelfLook.z);
      if (token !== moveToken) {
        return;
      }

      setView("shelf");
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * A point on the writing desk in world space.
   *
   * `x`, `y`, and `z` are the handmade-cabin coordinates. Returns the world
   * point. With no placed table the desk is at the origin and the point stays
   * where the handmade cabin put it. Does not move the desk.
   */
  function deskPoint(x: number, y: number, z: number): { x: number; y: number; z: number } {
    return framePoint(writing, { x, y, z });
  }

  /**
   * Turns the head to a yaw over a duration.
   *
   * `to` is the target yaw. `ms` is the duration. Returns a promise that
   * settles when the turn ends or a newer job replaces it. Reduced motion or
   * a non-positive duration jumps. A job already running is dropped so this
   * turn can start. Does not move the feet.
   */
  function easeYaw(to: number, ms: number): Promise<void> {
    return new Promise((resolve) => {
      if (job) {
        const previous = job;
        job = null;
        previous.resolve();
      }
      if (reducedMotion() || ms <= 0) {
        stance.rotation.y = to;
        resolve();
        return;
      }
      job = { kind: "turn", fromYaw: stance.rotation.y, toYaw: to, start: performance.now(), ms, resolve };
    });
  }

  /**
   * Stands the visitor at the desk and turns them toward the page.
   *
   * Takes no parameters. Returns nothing. Places the stance at the table
   * stand on the writing desk and yaws it toward the page. Does not change
   * the camera shot.
   */
  function standAtTable(): void {
    const stand = deskPoint(tableStand.x, tableStand.y, tableStand.z);
    const look = deskPoint(tableLook.x, 0, tableLook.z);
    stance.position.set(stand.x, 0, stand.z);
    stance.rotation.y = yawToFace(stand, look);
  }

  /**
   * Walks to the desk and looks across the page.
   *
   * Takes no parameters. Returns a promise that settles when the walk ends.
   * Waits until the saved yard has placed the desk, so the first walk does
   * not start at the origin. Then walks to the table stand.
   */
  async function walkToTable(): Promise<void> {
    // The saved yard may move the desk. Walking before that lands would start
    // from the origin.
    await yardReady;
    const stand = deskPoint(tableStand.x, tableStand.y, tableStand.z);
    const look = deskPoint(tableLook.x, 0, tableLook.z);
    await beginWalk(stand.x, stand.z, look.x, look.z);
  }

  /**
   * Comes inside if needed, shuts the glass doors, and walks to the table
   * stand.
   *
   * Takes no parameters. Returns a promise that settles when the walk ends or
   * a newer move cancels it. Does nothing while a scripted move is running.
   * The table lens looks down, so it waits until the feet arrive. Marks the
   * hall scripted, waits for the yard, stops the crickets, and switches to
   * the table view on arrival.
   */
  async function goTable(): Promise<void> {
    if (scripted) {
      return;
    }

    const token = ++moveToken;
    scripted = true;
    try {
      stopCrickets();
      await yardReady;
      if (!(await enterHallIfNeeded(token))) {
        return;
      }
      windowGoal = 0;
      // The table lens looks down. It waits until the feet arrive.
      await walkToTable();
      if (token !== moveToken) {
        return;
      }

      setView("table");
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Shows either the built shell or the handmade room.
   *
   * `crossed` is whether the visitor has come through the placed door.
   * Returns nothing. Called only when a placed door is the entrance, so the
   * two are never on screen together. Sets visibility on the handmade room,
   * the saved yard, and the cabin skin, then hides the extra table.
   */
  function applyCrossing(crossed: boolean): void {
    const show = entryShows(crossed);
    const shell = scene.getObjectByName("saved-yard");
    const skin = scene.getObjectByName("cabin-body");
    handmadeRoom.visible = show.room;
    if (shell) {
      shell.visible = show.shell;
    }
    if (skin) {
      skin.visible = show.room;
    }
    syncShellTable();
  }

  /**
   * Hides the shell's table while the room is showing the writing desk.
   *
   * Takes no parameters. Returns nothing. Does nothing when the saved yard is
   * missing. Otherwise shows each shell table only when the handmade room is
   * hidden, so the two copies are never on screen together.
   */
  function syncShellTable(): void {
    const shell = scene.getObjectByName("saved-yard");
    if (!shell) {
      return;
    }
    shell.traverse((node) => {
      if (node.userData.shellTable === true) {
        node.visible = !handmadeRoom.visible;
      }
    });
  }

  /**
   * Yaws the placed door by the same amount as the built-in leaf.
   *
   * `open` is the swing from 0 to 1. Returns nothing. Does nothing when the
   * saved yard is missing. The hinge is used once the model has loaded; until
   * then the whole piece turns from its base yaw.
   */
  function swingPlaced(open: number): void {
    const shell = scene.getObjectByName("saved-yard");
    if (!shell) {
      return;
    }
    const yaw = placedHingeYaw(open);
    shell.traverse((node) => {
      if (node.userData.swing !== true) {
        return;
      }
      const hinge = node.userData.hinge;
      if (hinge instanceof Object3D) {
        hinge.rotation.y = yaw;
        return;
      }
      if (typeof node.userData.baseYaw === "number") {
        node.rotation.y = node.userData.baseYaw + yaw;
      }
    });
  }

  /**
   * The covering light, or null when the page has no overlay.
   *
   * Takes no parameters. Returns the entry-light element, or null. Does not
   * change the overlay.
   */
  function entryLight(): HTMLElement | null {
    return document.getElementById("entry-light");
  }

  /**
   * How bright the covering light is, from 0 to 1.
   *
   * Takes no parameters. Returns the overlay opacity. A missing overlay
   * counts as fully up so the cross is not stuck outside. A value that is
   * not a number counts as 0. Does not change the overlay.
   */
  function readEntryLight(): number {
    const el = entryLight();
    if (!el) {
      return 1;
    }
    const value = Number(el.style.opacity || "0");
    return Number.isFinite(value) ? value : 0;
  }

  /**
   * Fades the covering light.
   *
   * `to` is the target opacity. Returns a promise that settles when the fade
   * ends or a newer fade replaces it. A missing overlay resolves at once.
   * Reduced motion jumps, because the move underneath is hidden either way.
   * A newer fade replaces one that is still running. The fade eases, so the
   * light does not blink on or off.
   */
  function fadeEntryLight(to: number): Promise<void> {
    const el = entryLight();
    if (!el) {
      return Promise.resolve();
    }
    const from = Number(el.style.opacity || "0");
    const startFrom = Number.isFinite(from) ? from : 0;
    const fade = ++entryFade;
    if (reducedMotion()) {
      if (fade === entryFade) {
        el.style.opacity = String(to);
      }
      return Promise.resolve();
    }
    const ms = 420;
    const started = performance.now();
    return new Promise((resolve) => {
      /**
       * One frame of the fade.
       *
       * Takes no parameters. Returns nothing. Stops and resolves when a newer
       * fade has taken over. Otherwise eases the overlay opacity and asks for
       * another frame until the fade ends.
       */
      const step = (): void => {
        if (fade !== entryFade) {
          resolve();
          return;
        }
        const k = Math.min(1, (performance.now() - started) / ms);
        el.style.opacity = String(startFrom + (to - startFrom) * smoothstep(k));
        if (k < 1) {
          requestAnimationFrame(step);
          return;
        }
        resolve();
      };
      step();
    });
  }

  /**
   * Covers the view, opens the placed door, then walks into the handmade room.
   *
   * `token` is the move token for this entry. Returns false when there is no
   * placed door or a newer move cancelled it, otherwise true. The light is
   * fully up before the leaf moves. The yard and the handmade room do not
   * share a floor, so the feet are set in the doorway while the light is up.
   * The light then fades, and a short walk goes from the doorway to the
   * interior stand. The gate lens looks up at the gable, so the walk up to
   * the door uses the standing lens. Holds the walk sway still for the entry.
   */
  async function playPlacedEntry(token: number): Promise<boolean> {
    if (!placedDoor) {
      return false;
    }
    entrySteady = true;
    try {
      applyCrossing(false);
      const approach = doorApproach(placedDoor.position, placedDoor.rotation[1]);
      // The gate lens looks up at the gable. The walk up to the door uses the standing lens.
      shot = "stand";
      gazePitch = null;
      await beginWalk(approach.stand.x, approach.stand.z, approach.look.x, approach.look.z);
      if (token !== moveToken) {
        return false;
      }
      stance.position.y = placedDoor.position[1];
      await fadeEntryLight(1);
      if (token !== moveToken || !canCross(readEntryLight())) {
        return false;
      }
      await swingFrontDoor(true);
      if (token !== moveToken) {
        return false;
      }
      applyCrossing(true);
      outsideShell = false;
      windowGoal = 0;
      gateOpen = false;
      setView("start");
      // The light still hides the room. The feet land in the doorway so the walk
      // that follows is the only move the visitor sees.
      stance.position.set(frontThreshold.x, 0, frontThreshold.z);
      stance.rotation.y = yawToFace(frontThreshold, standLook);
      gazePitch = null;
      snap = true;
      await fadeEntryLight(0);
      if (token !== moveToken) {
        return false;
      }
      await beginWalk(restPoint.x, restPoint.z, standLook.x, standLook.z);
      if (token !== moveToken) {
        return false;
      }
      frontDoorGoal = 0;
      frontDoorRaw = 0;
      frontDoorOpen = 0;
      swingPlaced(0);
      hooks.onDoorShut();
      return true;
    } finally {
      entrySteady = false;
    }
  }

  /**
   * Sets the front door's goal and waits for the swing.
   *
   * `open` is whether the door should open. Returns a promise that settles
   * when the wait ends. Sets the door goal. Reduced motion jumps the swing
   * to that goal after a zero wait. The leaf itself is stepped in the render
   * loop.
   */
  async function swingFrontDoor(open: boolean): Promise<void> {
    frontDoorGoal = open ? 1 : 0;
    await wait(reducedMotion() ? 0 : 1400);
    if (reducedMotion()) {
      frontDoorRaw = frontDoorGoal;
      frontDoorOpen = frontDoorGoal;
    }
  }

  /**
   * Plays the beats from outside the front door into the handmade room.
   *
   * `token` is the move token for this entry. Returns false when a newer move
   * cancelled it, otherwise true. The light is fully up before the leaf
   * swings, and it stays up until the visitor is inside, so the interior is
   * hidden for the whole opening. The window lens frames the valley and the
   * gate lens looks up, so the walk to the steps uses the standing lens.
   * Holds the walk sway still, then shuts the door and fades the light.
   */
  async function playDoorEntry(token: number): Promise<boolean> {
    entrySteady = true;
    try {
      for (const beat of doorEntryBeats()) {
        if (token !== moveToken) {
          return false;
        }
        if (beat.kind === "open") {
          await fadeEntryLight(1);
          if (token !== moveToken || !canCross(readEntryLight())) {
            return false;
          }
          await swingFrontDoor(true);
          continue;
        }
        if (beat.kind === "shut") {
          continue;
        }
        if (beat.kind === "enter" || beat.kind === "stance") {
          gateOpen = false;
          setView("start");
          // The outdoor door view looks down. Once the walk is inside, the room uses its own pitch.
          gazePitch = null;
        }
        if (beat.kind === "step") {
          // The window lens frames the valley and the gate lens looks up. The walk to the steps uses the standing lens.
          shot = "stand";
          gazePitch = null;
        }
        await beginWalk(beat.to.x, beat.to.z, beat.look.x, beat.look.z);
      }
      if (token !== moveToken) {
        return false;
      }
      frontDoorGoal = 0;
      frontDoorRaw = 0;
      frontDoorOpen = 0;
      if (frontLeaf) {
        frontLeaf.rotation.y = 0;
      }
      await fadeEntryLight(0);
      hooks.onDoorShut();
      return true;
    } finally {
      entrySteady = false;
    }
  }

  /**
   * Goes to the front gate.
   *
   * `canEnter` is whether the front door can be entered. Returns a promise
   * that settles when the arrival or the walk ends, or a newer move cancels
   * it. The first visit snaps there for the arrival; later visits walk out.
   * The gate lens looks up at the gable and the window lens frames the
   * valley, so a walk from inside or the porch keeps the standing lens until
   * the feet arrive. Marks the hall scripted, waits for the yard, and starts
   * the crickets on arrival.
   */
  async function goGate(canEnter: boolean): Promise<void> {
    const token = ++moveToken;
    scripted = true;
    gateOpen = canEnter;
    try {
      stopCrickets();
      const pieces = await yardReady;
      if (token !== moveToken) {
        return;
      }
      placedDoor = findPlacedDoor(pieces);
      if (!introduced) {
        introduced = true;
        windowGoal = 0;
        setView("gate");
        const arrivalDoor = placedDoor ?? {
          position: fallbackFrontDoor.position,
          rotation: [0, fallbackFrontDoor.yaw, 0] as const,
        };
        const arrival = doorView(arrivalDoor.position, arrivalDoor.rotation[1]);
        if (placedDoor) {
          outsideShell = true;
          applyCrossing(false);
        } else {
          outsideShell = false;
        }
        stance.position.set(arrival.stand.x, arrivalDoor.position[1], arrival.stand.z);
        stance.rotation.y = yawToFace(arrival.stand, arrival.look);
        gazePitch = DOOR_VIEW_PITCH;
        shot = "gate";
        snap = true;
        document.body.dataset.arrival = "scene";
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
        await wait(reducedMotion() ? 0 : 900);
        if (token !== moveToken) {
          return;
        }
        document.body.dataset.arrival = "buttons";
        startCrickets();
        refreshPickables();
        return;
      }
      if (outsideShell && placedDoor) {
        const approach = doorView(placedDoor.position, placedDoor.rotation[1]);
        windowGoal = 0;
        setView("gate");
        stance.position.set(approach.stand.x, placedDoor.position[1], approach.stand.z);
        stance.rotation.y = yawToFace(approach.stand, approach.look);
        gazePitch = DOOR_VIEW_PITCH;
        snap = true;
        startCrickets();
        refreshPickables();
        return;
      }
      const sideOutside = stance.position.x > ROOM.east - 0.2;
      if (!placedDoor) {
        const arrival = doorView(fallbackFrontDoor.position, fallbackFrontDoor.yaw);
        const atDoor = Math.abs(stance.position.x - arrival.stand.x) < 0.8 && stance.position.z > arrival.stand.z - 0.4;
        if (atDoor) {
          setView("gate");
          gazePitch = DOOR_VIEW_PITCH;
          stance.position.set(arrival.stand.x, 0, arrival.stand.z);
          stance.rotation.y = yawToFace(arrival.stand, arrival.look);
          snap = true;
        } else {
          // The gate lens looks up at the gable. The walk out keeps the standing lens.
          shot = "stand";
          gazePitch = null;
          await beginWalk(arrival.stand.x, arrival.stand.z, arrival.look.x, arrival.look.z);
          if (token !== moveToken) {
            return;
          }
          setView("gate");
          gazePitch = DOOR_VIEW_PITCH;
        }
        windowGoal = 0;
        startCrickets();
        refreshPickables();
        return;
      }
      if (sideOutside) {
        windowGoal = 0;
        // The window lens frames the valley. The step inside uses the standing lens.
        shot = "stand";
        gazePitch = null;
        await beginWalk(doorThreshold.x, doorThreshold.z, restPoint.x, restPoint.z);
        if (token !== moveToken) {
          return;
        }
      }
      const alreadyFront = stance.position.z > ROOM.front + 0.2;
      windowGoal = 0;
      if (alreadyFront) {
        setView("gate");
        stance.position.set(frontStand.x, 0, frontStand.z);
        stance.rotation.y = yawToFace(frontStand, frontLook);
        snap = true;
      } else {
        shot = "stand";
        gazePitch = null;
        await beginWalk(frontThreshold.x, frontThreshold.z, frontStand.x, frontStand.z);
        if (token !== moveToken) {
          return;
        }
        await beginWalk(frontStand.x, frontStand.z, frontLook.x, frontLook.z);
        if (token !== moveToken) {
          return;
        }
        setView("gate");
      }
      startCrickets();
      refreshPickables();
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Sets whether the front door can be entered, and refreshes what the
   * pointer can hit.
   *
   * `canEnter` is whether the door is open to enter. Returns nothing. Stores
   * the flag and rebuilds the pickable list.
   */
  function setGateOpen(canEnter: boolean): void {
    gateOpen = canEnter;
    refreshPickables();
  }

  /**
   * Returns to the interior stand.
   *
   * Takes no parameters. Returns a promise that settles when the walk or
   * entry ends, or a newer move cancels it. From the porch the walk comes
   * back through the glass doors. The front-door entry runs only when the
   * visitor is still outside that door. A placed-door arrival plays the
   * covered entry. Otherwise walks to the rest point. Stops the crickets.
   */
  async function goStart(): Promise<void> {
    const token = ++moveToken;
    scripted = false;
    if (document.body.dataset.arrival === "scene") {
      document.body.dataset.arrival = "buttons";
    }
    if (stance.position.y > 0.4 && !outsideShell) {
      stance.position.set(frontStand.x, 0, frontStand.z);
      stance.rotation.y = yawToFace(frontStand, frontLook);
      gazePitch = null;
    }
    const sideOutside = stance.position.x > ROOM.east - 0.2;
    const frontOutside = stance.position.z > ROOM.front + 0.2;
    stopCrickets();
    if (!outsideShell && sideOutside && !frontOutside) {
      scripted = true;
      try {
        // The valley lens looks out. The walk back uses the standing lens, and the
        // doors stay open until the feet are in the opening.
        shot = "stand";
        gazePitch = null;
        const exit = patioWalk();
        if (!(await waitForGlassOpen(token))) {
          return;
        }
        await beginWalk(exit.via.x, exit.via.z, restPoint.x, restPoint.z);
        if (token !== moveToken) {
          return;
        }
        windowGoal = 0;
        setView("start");
        await beginWalk(restPoint.x, restPoint.z, standLook.x, standLook.z);
      } finally {
        if (token === moveToken) {
          scripted = false;
        }
      }
      return;
    }
    if (!outsideShell && frontOutside) {
      scripted = true;
      try {
        if (!(await playDoorEntry(token))) {
          return;
        }
      } finally {
        if (token === moveToken) {
          scripted = false;
        }
      }
      return;
    }
    if (outsideShell && placedDoor) {
      scripted = true;
      try {
        if (!(await playPlacedEntry(token))) {
          return;
        }
      } finally {
        if (token === moveToken) {
          scripted = false;
        }
      }
      return;
    }
    windowGoal = 0;
    setView("start");
    await beginWalk(restPoint.x, restPoint.z, standLook.x, standLook.z);
    if (token !== moveToken) {
      return;
    }
  }

  /**
   * Holds the walk until the glass leaves have swung open.
   *
   * `token` is the move token for this wait. Returns false when a newer move
   * cancelled it or the doors did not open, otherwise true. Sets the glass
   * goal open. Reduced motion snaps the leaves open. The swing follows each
   * frame, and a slow frame still moves the feet on the clock, so a fixed
   * pause can end while the doors are shut.
   */
  async function waitForGlassOpen(token: number): Promise<boolean> {
    windowGoal = 1;
    if (reducedMotion()) {
      windowRaw = 1;
      windowOpen = 1;
      setGlassOpen(windowRoot, windowOpen);
      return token === moveToken;
    }

    const started = performance.now();
    while (windowOpen < 0.98) {
      if (token !== moveToken) {
        return false;
      }
      if (performance.now() - started > 20000) {
        break;
      }
      await wait(40);
    }

    return token === moveToken && windowOpen >= 0.98;
  }

  /**
   * Opens the glass doors, walks through the opening, and stops at the rail
   * looking at the valley.
   *
   * Takes no parameters. Returns a promise that settles when the walk ends or
   * a newer move cancels it. Does nothing while a scripted move is running.
   * Someone already on the side porch does not step back in. Coming from the
   * front door, the walk inside keeps the standing lens. Marks the hall
   * scripted, stops the crickets, waits for the leaves to open, and starts
   * the crickets on the porch.
   */
  async function goWindow(): Promise<void> {
    if (scripted) {
      return;
    }

    const token = ++moveToken;
    scripted = true;
    try {
      stopCrickets();
      const sideOutside = stance.position.x > ROOM.east - 0.2;
      const frontOutside = stance.position.z > ROOM.front + 0.2;
      if (!sideOutside && frontOutside) {
        shot = "stand";
        gazePitch = null;
        await beginWalk(frontThreshold.x, frontThreshold.z, restPoint.x, restPoint.z);
        if (token !== moveToken) {
          return;
        }
        await beginWalk(restPoint.x, restPoint.z, standLook.x, standLook.z);
        if (token !== moveToken) {
          return;
        }
      }
      const exit = patioWalk();
      if (!sideOutside) {
        // Face the glass before it swings, so the opening stays in frame.
        setView("window");
        await easeYaw(
          yawToFace({ x: stance.position.x, z: stance.position.z }, { x: exit.via.x, z: exit.via.z }),
          480,
        );
        if (token !== moveToken) {
          return;
        }
      }
      windowGoal = 1;
      await wait(reducedMotion() ? 0 : 720);
      if (token !== moveToken) {
        return;
      }

      setView("window");
      if (!sideOutside) {
        await beginWalk(exit.via.x, exit.via.z, exit.stand.x, exit.stand.z);
        if (token !== moveToken) {
          return;
        }
      }
      // The doorway walk stays inside. The next walk crosses the glass, so it
      // waits until the leaves are open.
      if (!(await waitForGlassOpen(token))) {
        return;
      }
      await beginWalk(exit.stand.x, exit.stand.z, exit.look.x, exit.look.z);
      if (token !== moveToken) {
        return;
      }

      startCrickets();
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  // Pads stay invisible so they are not part of the shelf walk target. Show them for this one ray.
  /**
   * The shelf roll in the cubby under the pointer.
   *
   * Takes no parameters. Returns that roll, or undefined when the ray misses
   * or the cubby is empty. The pads are shown only for this ray, then hidden
   * again unless a cubby is being chosen. When several rolls share a cubby,
   * picks the nearest to the hit point. Does not open the roll.
   */
  function scrollInCubbyAlongRay(): ScrollMesh | undefined {
    for (const pad of cubbyPads) {
      pad.visible = true;
    }

    const hit = raycaster.intersectObjects(cubbyPads, false)[0];
    for (const pad of cubbyPads) {
      pad.visible = pickingCubby;
    }

    const index = hit?.object.userData.index;
    if (typeof index !== "number") {
      return undefined;
    }

    const inCubby = scrolls.filter((item) => item.place === "shelf" && item.cubby === index);
    if (inCubby.length === 0 || !hit) {
      return undefined;
    }

    const point = hit.point;
    const places = inCubby.map((scroll) => {
      const world = new Vector3();
      scroll.root.getWorldPosition(world);
      return world;
    });
    const picked = nearestIndex(point, places);
    return picked >= 0 ? inCubby[picked] : undefined;
  }

  /**
   * Handles a click: a cubby choice, the gate door, a caret, or a walk, coin,
   * sip, raven, or scroll.
   *
   * `kind`, `id`, and `index` name the hit. `hit` is the optional ray hit,
   * used to place the caret on the page. Returns nothing. A cubby choice
   * takes only a free cubby. A scripted move ignores the click. The bedroom
   * door does nothing. At the gate, an open door asks the desk to enter. On
   * the page, a click places the caret. From the table, the coin, mug, raven,
   * scroll, and blank respond. On the shelf, a roll opens. The porch has no
   * click targets. From the interior stand, the shelf, table, and patio start
   * their walks.
   */
  function act(kind: string, id: string, index: number, hit?: Intersection): void {
    if (pickingCubby) {
      // While a cubby is being chosen, only a free cubby takes the click.
      if (kind === "cubby" && nextSeatIn(index, takenSeats()) >= 0) {
        cubbyChoice?.(index);
      }
      return;
    }

    if (scripted) {
      return;
    }

    // The bedroom door is inert. It is not a walk and not a room.
    if (kind === "bedroom") {
      return;
    }

    if (view === "gate") {
      // At the gate, only an open door starts the entry. Other hits do nothing.
      if ((kind === "door" || kind === "window") && gateOpen) {
        hooks.onEnterDoor();
      }
      return;
    }

    if (view === "page") {
      if (kind === "scroll") {
        const spot = hit ? caretOnPage(hit) : null;
        if (spot) {
          hooks.onPlaceCaret(spot.field, spot.index);
        } else {
          hooks.onPlaceCaret(inkField, inkField === "title" ? inkTitle.length : inkBody.length);
        }
      }
      return;
    }

    // At the table, only the things on the table respond. The shelf and the door do not.
    if (view === "table") {
      if (tableIgnores(kind)) {
        return;
      }

      if (kind === "coin") {
        const coin = coins.find((item) => item.index === index);
        if (coin) {
          flipCoin(coin);
        }
        return;
      }

      if (kind === "mug") {
        drink();
        return;
      }

      if (kind === "raven") {
        flapWings();
        return;
      }

      if ((kind === "scroll" || kind === "blank") && openScroll) {
        if (deliveryWaiting) {
          hooks.onBreakSeal();
          return;
        }
        hooks.onRead();
        return;
      }

      if (kind === "blank" && !openScroll) {
        hooks.onNewScroll();
      }
      return;
    }

    if (view === "shelf") {
      // The roll's end is a small target. A miss still asks which cubby the
      // pointer is over.
      const chosen = kind === "scroll" ? id : (scrollInCubbyAlongRay()?.id ?? "");
      const scroll = scrolls.find((item) => item.id === chosen && item.place === "shelf");
      if (scroll) {
        hooks.onOpenScroll(scroll.id);
      }
      return;
    }

    // The porch has no click targets. Back is the only control, and it is not a canvas hit.
    if (view === "window") {
      return;
    }

    // Only the interior stand offers the shelf, table, and patio walks.
    const walks = insideWalks(view);
    if (walks.shelf && (kind === "shelf" || kind === "scroll")) {
      void goShelf();
      return;
    }

    if (walks.table && kind === "table") {
      void goTable();
      return;
    }

    if (walks.patio && kind === "window") {
      void goWindow();
    }
  }

  /**
   * Moves a scroll along the carry curve.
   *
   * `scroll` is the roll to move. `from` and `to` are the flight ends. `ms`
   * is the duration. `token` is the move token. Returns a promise that
   * settles true when the glide ends, or false when a newer move cancelled
   * it. Reduced motion jumps to the end. Moves the scroll root each frame.
   */
  function glide(scroll: ScrollMesh, from: Vector3, to: Vector3, ms: number, token: number): Promise<boolean> {
    const duration = reducedMotion() ? 0 : ms;
    const started = performance.now();
    return new Promise((resolve) => {
      /**
       * One frame of the glide.
       *
       * Takes no parameters. Returns nothing. Stops early and resolves false
       * when the move token has changed. Otherwise places the scroll on the
       * carry curve and asks for another frame until the glide ends.
       */
      const step = (): void => {
        if (token !== moveToken) {
          resolve(false);
          return;
        }

        const k = duration === 0 ? 1 : Math.min(1, (performance.now() - started) / duration);
        const point = carryPoint(k, from, to);
        scroll.root.position.set(point.x, point.y, point.z);
        if (k < 1) {
          requestAnimationFrame(step);
          return;
        }

        resolve(true);
      };
      step();
    });
  }

  /**
   * Flies a shelf roll to the table while the visitor walks to the table
   * stand, then opens it.
   *
   * `id` is the draft id. Returns a promise that settles when the carry ends
   * or a newer move cancels it. Does nothing while a scripted move is
   * running. The desk can show during the walk. The table lens looks down, so
   * it waits until the feet arrive and the roll stays in view. Marks the hall
   * scripted, sends other open rolls back to the shelf, and lays the carried
   * roll on the table.
   */
  async function carry(id: string): Promise<void> {
    if (scripted) {
      return;
    }

    scripted = true;
    const token = ++moveToken;
    stopCrickets();
    hoverId = "";
    try {
      let scroll = scrolls.find((item) => item.id === id);
      if (!scroll) {
        scroll = makeScroll(id, "", scrolls.length);
        scrolls.push(scroll);
        layoutShelf();
        refreshPickables();
      }

      for (const item of scrolls) {
        if (item !== scroll && item.place !== "shelf") {
          item.place = "shelf";
        }
      }

      if (scroll.root.parent !== scene) {
        scene.attach(scroll.root);
      }

      const from = scroll.root.position.clone();
      scroll.place = "hand";
      scroll.flat.visible = false;
      scroll.rolled.visible = true;
      scroll.rolled.rotation.set(0, 0, -Math.PI / 2);
      await yardReady;
      const spot = deskPoint(SCROLL_AT.x, SCROLL_AT.y, SCROLL_AT.z);
      const to = new Vector3(spot.x, spot.y, spot.z);
      const flight = glide(scroll, from, to, 1100, token);
      const roomShot = shot;
      // The desk can show during the walk. The table lens looks down, so the
      // walk keeps the room shot and the table framing waits until the feet
      // arrive and the roll stays in view.
      setView("table");
      shot = roomShot;
      await walkToTable();
      if (token === moveToken) {
        shot = "table";
      }
      const arrived = await flight;
      if (!arrived || token !== moveToken) {
        return;
      }

      putOnTable(scroll);
      seatedId = id;
      layoutShelf();
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Drops a draft open on the table and snaps the stand there, without the
   * carry walk.
   *
   * `id` is the draft id. Returns nothing. An empty id does nothing. A draft
   * already open at the table does nothing. Makes the scroll when needed,
   * sends other open rolls back to the shelf, cancels a running walk, snaps
   * the table shot, and switches to the table view.
   */
  function presentDraft(id: string): void {
    if (!id) {
      return;
    }

    if (seatedId === id && openScroll?.id === id && view === "table") {
      return;
    }

    let scroll = scrolls.find((item) => item.id === id);
    if (!scroll) {
      scroll = makeScroll(id, "", scrolls.length);
      scrolls.push(scroll);
    }

    for (const item of scrolls) {
      if (item !== scroll && item.place !== "shelf") {
        item.place = "shelf";
      }
    }

    if (job?.kind === "walk") {
      const previous = job;
      job = null;
      previous.resolve();
    }

    moveToken += 1;
    scripted = false;
    stopCrickets();
    windowGoal = 0;
    putOnTable(scroll);
    seatedId = id;
    layoutShelf();
    standAtTable();
    // This path skips the carry walk, so the table lens snaps instead of easing.
    pitch = pitchFor("table");
    camera.fov = fovFor("table");
    camera.updateProjectionMatrix();
    snap = true;
    setView("table");
  }

  /**
   * True when some cubby still has an open seat.
   *
   * Takes no parameters. Returns whether a free seat remains. Does not move
   * any roll.
   */
  function shelfHasRoom(): boolean {
    return nextOpenSeat(takenSeats()) !== null;
  }

  /**
   * Lifts the open scroll, lets the visitor pick a cubby, and sets the roll
   * there.
   *
   * Takes no parameters. Returns a promise that settles true when the roll is
   * placed, or false when there is no open scroll, a scripted move is
   * running, the shelf is full, or the choice is cancelled. The shelf view
   * can show while they choose. The wide shelf lens waits until the feet
   * arrive, so the walk uses the standing lens. A cancel puts the sealed roll
   * back on the table.
   */
  async function shelveOpen(): Promise<boolean> {
    if (!openScroll || scripted || !shelfHasRoom()) {
      return false;
    }

    scripted = true;
    const token = ++moveToken;
    const scroll = openScroll;
    let placed = false;
    try {
      laySealed(scroll);
      const from = scroll.root.position.clone();
      const lifted = from.clone();
      lifted.y += 0.42;
      scroll.place = "hand";
      const up = await glide(scroll, from, lifted, 450, token);
      if (!up) {
        return false;
      }

      setView("shelf");
      // The wide shelf lens waits until the feet arrive, so the walk uses the
      // standing lens.
      shot = "stand";
      showCubbyChoice(true);
      const walk = beginWalk(shelfStand.x, shelfStand.z, shelfLook.x, shelfLook.z);
      const chosen = await new Promise<number>((resolve) => {
        /**
         * Records the cubby the visitor picked and ends the wait.
         *
         * `index` is the chosen cubby. Returns nothing. Clears the choice
         * handlers and resolves the wait with that cubby.
         */
        cubbyChoice = (index) => {
          cubbyChoice = null;
          cancelChoice = null;
          resolve(index);
        };
        /**
         * Ends the wait with no cubby chosen.
         *
         * Takes no parameters. Returns nothing. Clears the choice handlers
         * and resolves the wait with -1.
         */
        cancelChoice = () => {
          cubbyChoice = null;
          cancelChoice = null;
          resolve(-1);
        };
      });
      await walk;
      showCubbyChoice(false);
      if (chosen < 0 || token !== moveToken) {
        putOnTable(scroll);
        laySealed(scroll);
        setView("table");
        return false;
      }

      shot = "shelf";
      scroll.cubby = chosen;
      scroll.seat = -1;
      scroll.place = "shelf";
      openScroll = null;
      seatedId = "";
      layoutShelf();
      const home = new Vector3();
      scroll.root.getWorldPosition(home);
      scene.attach(scroll.root);
      scroll.root.position.copy(lifted);
      scroll.place = "hand";
      const down = await glide(scroll, lifted, home, 800, token);
      if (!down) {
        scroll.place = "shelf";
        layoutShelf();
        syncBlank();
        return false;
      }

      scroll.place = "shelf";
      layoutShelf();
      syncBlank();
      placed = true;
      return true;
    } finally {
      showCubbyChoice(false);
      cubbyChoice = null;
      cancelChoice = null;
      if (!placed && openScroll === scroll && scroll.place !== "table") {
        putOnTable(scroll);
        laySealed(scroll);
      }

      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Sends every scroll back to the shelf and walks to the interior stand.
   *
   * Takes no parameters. Returns a promise that settles when the walk ends or
   * a newer move cancels it. Skipped during a scripted move or a shot
   * preview. Hides the parcel, clears the open scroll, shuts the glass,
   * switches to the stand, and walks to the rest point.
   */
  async function browse(): Promise<void> {
    // A shot preview already placed the camera. Walking to the stand would
    // undo that still.
    if (scripted || new URLSearchParams(window.location.search).get("shot")) {
      return;
    }

    scripted = true;
    const token = ++moveToken;
    stopCrickets();
    try {
      parcel.visible = false;
      if (parcel.parent !== scene) {
        scene.add(parcel);
      }

      for (const scroll of scrolls) {
        if (scroll.place !== "shelf") {
          scroll.place = "shelf";
        }
      }

      openScroll = null;
      seatedId = "";
      windowGoal = 0;
      layoutShelf();
      syncBlank();
      setView("start");
      await beginWalk(restPoint.x, restPoint.z, standLook.x, standLook.z);
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  // The editor bar (and its Seal button) shows as soon as a carry sets the table view, while the walk is still
  // running. Rather than skipping the roll when Seal lands mid-walk, wait for the current move to settle first.
  // Tuning: SEAL_WAIT_MS = longest wait for a running move before giving up on the roll (the seal still saves).
  const SEAL_WAIT_MS = 4000;
  /**
   * Waits out a walk already in progress, returns to the table stand, then
   * rolls the open sheet and stamps the wax.
   *
   * Takes no parameters. Returns a promise that settles when the seal ends,
   * the wait runs out, or a newer move cancels it. The roll itself does not
   * move the camera. Coming from the page, the walk uses the standing lens so
   * the table framing waits until the feet arrive. Marks the hall scripted
   * and lays the sealed roll when the stamp finishes.
   */
  async function rollAndSeal(): Promise<void> {
    for (let waited = 0; scripted && waited < SEAL_WAIT_MS; waited += 50) {
      await wait(50);
    }

    if (scripted) {
      return;
    }

    scripted = true;
    const token = ++moveToken;
    stopCrickets();
    try {
      const fromPage = view === "page";
      if (view !== "table") {
        setView("table");
      }

      // Coming from the page, the walk uses the standing lens so the table
      // framing waits until the feet arrive. The roll itself does not move
      // the camera.
      shot = fromPage ? "stand" : "table";
      await walkToTable();
      if (token !== moveToken) {
        return;
      }

      shot = "table";
      await beginTimed("seal", 1400);
      if (openScroll && token === moveToken) {
        laySealed(openScroll);
      }
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Seals the open scroll and sends the raven out the doors with it.
   *
   * Takes no parameters. Returns a promise that settles when the send ends,
   * the wait runs out, or there is no open scroll. Coming from the page, the
   * visitor steps back first. The flight itself stays at the table. Marks the
   * hall scripted, then perches the raven, shuts the glass, and turns back to
   * the page.
   */
  async function deliverScroll(): Promise<void> {
    for (let waited = 0; scripted && waited < SEAL_WAIT_MS; waited += 50) {
      await wait(50);
    }

    if (scripted || !openScroll) {
      return;
    }

    scripted = true;
    carrying = true;
    const token = ++moveToken;
    const scroll = openScroll;
    try {
      const fromPage = view === "page";
      setView("table");
      laySealed(scroll);
      if (fromPage) {
        // Coming from the page, the visitor steps back first. The table lens
        // looks down, so the walk uses the standing lens.
        shot = "stand";
        await walkToTable();
        if (token !== moveToken) {
          return;
        }
      }

      shot = "table";
      standAtTable();
      // The flight stays at the table. The gaze looks down at the sealed roll
      // until the raven takes it.
      gazePitch = 0.9;
      if (reducedMotion()) {
        flapUntil = performance.now() + 80;
        windowGoal = 1;
        await wait(80);
        return;
      }

      await beginTimed("send", 6400);
    } finally {
      gazePitch = null;
      carrying = false;
      if (scroll.root.parent === raven) {
        scene.attach(scroll.root);
      }
      scroll.root.visible = false;
      perchRaven();
      windowGoal = 0;
      shot = "table";
      const stand = deskPoint(tableStand.x, tableStand.y, tableStand.z);
      const look = deskPoint(tableLook.x, 0, tableLook.z);
      stance.position.set(stand.x, 0, stand.z);
      if (reducedMotion()) {
        stance.rotation.y = yawToFace(stand, look);
      } else {
        await easeYaw(yawToFace(stand, look), 560);
      }
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Drops the scroll after a successful send, or lays it sealed on the table
   * again when the send failed.
   *
   * `sent` is whether the send succeeded. Returns nothing. With no open
   * scroll, syncs the blank and the pickables. A failed send shows the roll
   * and lays it sealed. A successful send removes the open scroll.
   */
  function finishSend(sent: boolean): void {
    if (!openScroll) {
      syncBlank();
      refreshPickables();
      return;
    }

    if (!sent) {
      openScroll.root.visible = true;
      laySealed(openScroll);
      return;
    }

    removeOpen();
  }

  /**
   * Flaps the raven on its perch for a short beat.
   *
   * Takes no parameters. Returns a promise that settles when the beat ends or
   * a newer move cancels it. Does nothing while a scripted move is running.
   * Marks the hall scripted, perches the raven, and waits out the flap.
   */
  async function handToRaven(): Promise<void> {
    if (scripted) {
      return;
    }

    scripted = true;
    const token = ++moveToken;
    try {
      perchRaven();
      flapUntil = performance.now() + (reducedMotion() ? 80 : 700);
      await wait(reducedMotion() ? 0 : 700);
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Opens the glass doors and flies the raven in to its perch.
   *
   * Takes no parameters. Returns a promise that settles when the flight ends
   * or a newer move cancels it. Does nothing while a scripted move is
   * running. Stays on the room's shot. A raven shot has no eye or lens of its
   * own, so switching to one dropped the eye and widened the view, then eased
   * back. Marks the hall scripted, shows the parcel, and eases back to the
   * room view after the flight.
   */
  async function arrive(): Promise<void> {
    if (scripted) {
      return;
    }

    scripted = true;
    const token = ++moveToken;
    try {
      // Stay on the room's shot. A raven shot has no eye or lens of its own, so
      // switching to one dropped the eye and widened the view, then eased back.
      parcel.visible = true;
      windowGoal = 1;
      await beginTimed("arrive", 1700);
      perchRaven();
      if (view !== "window") {
        windowGoal = 0;
      }
      // Ease back to the room view; a snap here read as a pop after the arrival.
      shot = view === "table" ? "table" : "stand";
      gazePitch = null;
    } finally {
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Screen point for the empty table slot.
   *
   * Takes no parameters. Returns the stage pixel, or null when a scroll is
   * open, the view is not the table, or the slot is behind the camera. Does
   * not move the camera.
   */
  function emptyAnchor(): { left: number; top: number } | null {
    if (view !== "table" || openScroll) {
      return null;
    }

    const spot = deskPoint(SCROLL_AT.x, SCROLL_AT.y + 0.02, SCROLL_AT.z);
    scratch.set(spot.x, spot.y, spot.z);
    return project(scratch);
  }

  /**
   * Screen rectangle of the open sheet when it is on the table in the table
   * view.
   *
   * Takes no parameters. Returns the rectangle, or null when no sheet is
   * open, the view is not the table, or the projected sheet is too small.
   * Caps the rectangle so the page UI stays on the canvas. Does not move the
   * sheet.
   */
  function scrollRect(): HallRect | null {
    if (!openScroll || openScroll.place !== "table" || view !== "table") {
      return null;
    }

    const sheet = openScroll.flat.children[0];
    if (!sheet) {
      return null;
    }

    sheet.updateWorldMatrix(true, false);
    const hw = OPEN_SHEET_W / 2;
    const hd = OPEN_SHEET_D / 2;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const x of [-hw, hw]) {
      for (const y of [-hd, hd]) {
        sheetCorner.set(x, y, 0).applyMatrix4(sheet.matrixWorld);
        const at = project(sheetCorner);
        if (!at) {
          continue;
        }

        minX = Math.min(minX, at.left);
        minY = Math.min(minY, at.top);
        maxX = Math.max(maxX, at.left);
        maxY = Math.max(maxY, at.top);
      }
    }

    if (!Number.isFinite(minX) || maxX - minX < 8 || maxY - minY < 8) {
      return null;
    }

    let width = maxX - minX;
    let height = maxY - minY;
    const maxWidth = canvas.clientWidth * 0.5;
    const maxHeight = canvas.clientHeight * 0.78;
    const scale = Math.min(1, maxWidth / width, maxHeight / height);
    width *= scale;
    height *= scale;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    return {
      left: cx - width / 2,
      top: Math.max(8, cy - height / 2),
      width,
      height,
    };
  }

  /**
   * Rebuilds the shelf rolls from these rows, keeping any scroll that is not
   * on the shelf.
   *
   * `rows` are the drafts to show. Returns nothing. Removes shelf rolls from
   * the scene, reuses a kept scroll when the id matches, restores cubby and
   * seat from a remembered roll, then lays the shelf out and refreshes the
   * blank and the pickables.
   */
  function setScrolls(rows: HallScroll[]): void {
    const remembered = new Map(scrolls.map((scroll) => [scroll.id, scroll]));
    const kept = scrolls.filter((scroll) => scroll.place !== "shelf");
    for (const scroll of scrolls) {
      if (scroll.place === "shelf") {
        scroll.root.removeFromParent();
      }
    }

    const next: ScrollMesh[] = [];
    rows.forEach((row, index) => {
      const existing = kept.find((scroll) => scroll.id === row.id);
      if (existing) {
        existing.title = row.title;
        existing.note = row.note ?? "";
        next.push(existing);
        return;
      }

      const made = makeScroll(row.id, row.title, index, row.note ?? "");
      const old = remembered.get(row.id);
      if (old) {
        made.cubby = old.cubby;
        made.seat = old.seat;
        made.sealed = old.sealed;
      }

      next.push(made);
    });
    for (const scroll of kept) {
      if (!next.some((item) => item.id === scroll.id)) {
        next.push(scroll);
      }
    }

    scrolls = next;
    layoutShelf();
    syncBlank();
    refreshPickables();
  }

  /**
   * Removes the open scroll from the scene and from the list.
   *
   * Takes no parameters. Returns nothing. With no open scroll, syncs the
   * blank and the pickables. Otherwise clears the open, seated, sealed, and
   * waiting flags, drops the roll from the list and the scene, and lays the
   * shelf out again.
   */
  function removeOpen(): void {
    if (!openScroll) {
      syncBlank();
      refreshPickables();
      return;
    }

    const gone = openScroll;
    openScroll = null;
    seatedId = "";
    sealedRest = false;
    deliveryWaiting = false;
    scrolls = scrolls.filter((scroll) => scroll.id !== gone.id);
    gone.root.removeFromParent();
    layoutShelf();
    syncBlank();
    refreshPickables();
  }

  canvas.addEventListener("wheel", (event) => {
    if ((view !== "table" && view !== "page") || !openScroll?.flat.visible) {
      return;
    }

    if (inkExtent <= inkCanvas.height) {
      return;
    }

    event.preventDefault();
    scrollInk(event.deltaY);
  }, { passive: false });

  canvas.addEventListener("pointermove", (event) => {
    if (pickingCubby) {
      // While a cubby is being chosen, hover only paints the pads.
      const hit = pick(event);
      const foundKind = findKind(hit?.object ?? null);
      paintCubbyHover(foundKind.kind === "cubby" ? foundKind.index : -1);
      canvas.style.cursor = foundKind.kind === "cubby" ? "pointer" : "default";
      return;
    }

    if (scripted) {
      // A scripted walk ignores hover, so a click cannot start a second move.
      hoverId = "";
      setHoverTarget(null);
      canvas.style.cursor = "default";
      return;
    }

    const hit = pick(event);
    const foundKind = findKind(hit?.object ?? null);
    if (view === "shelf") {
      let scroll = foundKind.kind === "scroll"
        ? scrolls.find((item) => item.id === foundKind.id && item.place === "shelf")
        : undefined;
      if (!scroll) {
        // The roll's end is a small target. The cubby in front of it is the thing you actually point at.
        scroll = scrollInCubbyAlongRay();
      }

      if (scroll) {
        hoverId = scroll.id;
        setHoverTarget(null);
        canvas.style.cursor = "pointer";
        return;
      }
    }

    hoverId = "";
    const walks = insideWalks(view);
    const onTable = view === "table" && !tableIgnores(foundKind.kind);
    const actionable = (view === "gate" && foundKind.kind === "door" && gateOpen)
      || (walks.shelf && (foundKind.kind === "shelf" || foundKind.kind === "scroll"))
      || (walks.table && foundKind.kind === "table")
      || (walks.patio && foundKind.kind === "window")
      || onTable;
    canvas.style.cursor = actionable ? "pointer" : "default";
    setHoverTarget(actionable ? hit?.object ?? null : null);
  });
  canvas.addEventListener("pointerleave", () => {
    hoverId = "";
    setHoverTarget(null);
    tip.hidden = true;
    canvas.style.cursor = "default";
  });
  canvas.addEventListener("click", (event) => {
    const hit = pick(event);
    if (!hit) {
      return;
    }

    const foundKind = findKind(hit.object);
    act(foundKind.kind, foundKind.id, foundKind.index, hit);
  });

  /**
   * Records where the visitor stands, so the porch stop can be read from the
   * page.
   *
   * Takes no parameters. Returns nothing. Writes the stance x, z, and yaw
   * onto the document body.
   */
  function markFeet(): void {
    document.body.dataset.feetX = stance.position.x.toFixed(2);
    document.body.dataset.feetZ = stance.position.z.toFixed(2);
    document.body.dataset.yaw = stance.rotation.y.toFixed(3);
  }

  perchRaven();
  refreshPickables();
  neck.rotation.x = -pitch; // pitch > 0 looks down (see the render loop)

  timer.update();
  renderer.setAnimationLoop((frame) => {
    timer.update(frame);
    const dt = Math.min(0.05, timer.getDelta());
    const now = performance.now();
    const time = now / 1000;
    if (job?.kind === "walk" && !reducedMotion()) {
      const next = phase + dt * 9;
      // One footstep each half gait cycle, so the desk can play the step.
      if (Math.floor(next / Math.PI) > Math.floor(phase / Math.PI)) {
        hooks.onStep();
      }

      phase = next;
    }

    updateJob(now);
    updateCoins(now);
    if (job?.kind !== "seal") {
      pressStamp.visible = false;
    }

    if (job?.kind !== "arrive" && job?.kind !== "send" && !carrying) {
      perchRaven();
    }

    // The chair's top rail pokes into the corner of the table view: fade it out once the walker is nearly at the table
    // stand in the table shot, and back in when they leave. Tuning: CHAIR_FADE_RADIUS.
    const chairStand = deskPoint(tableStand.x, 0, tableStand.z);
    const chairWant = shot === "table" && within(stance.position, chairStand, CHAIR_FADE_RADIUS) ? 0 : 1;
    chairFade = reducedMotion() ? chairWant : chairFade + (chairWant - chairFade) * Math.min(1, dt * 6);
    chairMat.transparent = chairFade < 0.999;
    chairMat.opacity = chairFade;
    chair.visible = chairFade > 0.01;

    const flapping = now < flapUntil || job?.kind === "arrive" || job?.kind === "send";
    const flap = flapping ? 0.7 : 0.12;
    // Wings stay folded on the perch and swing open while flapping/flying (same triggers as before).
    wingOpen = reducedMotion() ? (flapping ? 1 : 0) : wingOpen + ((flapping ? 1 : 0) - wingOpen) * Math.min(1, dt * 10);
    bird.foldL.rotation.y = -RAVEN_SPREAD * wingOpen;
    bird.foldR.rotation.y = RAVEN_SPREAD * wingOpen;
    if (!reducedMotion()) {
      const swing = Math.sin(time * (flap > 0.3 ? 14 : 2.2));
      bird.wingL.rotation.z = wingOpen * (0.3 + swing * flap) + (1 - wingOpen) * swing * 0.02;
      bird.wingR.rotation.z = -bird.wingL.rotation.z;
    } else if (flapping) {
      bird.wingL.rotation.z = 0.9;
      bird.wingR.rotation.z = -0.9;
    } else {
      bird.wingL.rotation.z = 0;
      bird.wingR.rotation.z = 0;
    }

    // Flame flicker only. Not a heading.
    fireLight.intensity = CABIN_FIRE_INTENSITY - 3 + Math.sin(time * 9) * 4;
    fireSpill.intensity = FIRE_SPILL + Math.sin(time * 9 + 0.6) * 0.8;
    fitVignette();
    emberMat.color.setScalar(0.8 + Math.sin(time * 3.1) * 0.12 + Math.sin(time * 7.7) * 0.08);
    for (const lanternLight of wallLanterns) {
      lanternLight.intensity = WALL_LANTERN_LIGHT + Math.sin(time * 7.3) * 0.25 + Math.sin(time * 19.1) * 0.12;
    }
    for (const lamp of frontLanterns) {
      const flick = reducedMotion() ? 1 : lanternFlicker(time, lamp.phase);
      lamp.light.intensity = lamp.base * flick;
      const dance = reducedMotion() ? 0 : flameDance(time, lamp.phase);
      lamp.flame.scale.set(1 - dance * 0.35, 1 + dance, 1 - dance * 0.2);
      lamp.flame.position.y = lamp.restY + Math.max(0, dance) * 0.02;
    }
    if (!reducedMotion()) {
      for (const crown of pines) {
        const phase = Number(crown.userData.sway ?? 0);
        crown.rotation.z = Math.sin(time * 0.7 + phase * 6.2) * 0.03;
        crown.rotation.x = Math.sin(time * 0.45 + phase * 4.1) * 0.016;
      }
    }
    for (const puff of smoke) {
      const i = Number(puff.userData.smokeIndex ?? 0);
      const rise = (time * 0.22 + i * 0.18) % 1;
      puff.position.y = 6.4 + rise * 1.35 + i * 0.08;
      puff.position.x = 0.15 + Math.sin(time * 0.7 + i) * 0.12;
      puff.position.z = ROOM.back - 0.25 - rise * 0.35;
      puff.scale.setScalar(0.7 + rise * 0.9 + i * 0.05);
      const mat = puff.material;
      if (mat instanceof MeshBasicMaterial) {
        mat.opacity = 0.38 * (1 - rise);
      }
    }
    for (const [i, flame] of candleFlames.entries()) {
      flame.scale.set(1 + Math.sin(time * 17 + i * 2) * 0.08, 0.85 + Math.sin(time * 13 + i * 2.4) * 0.15, 1);
    }
    for (let i = 0; i < flames.length; i += 1) {
      const flame = flames[i];
      if (!flame) {
        continue;
      }

      flame.scale.y = 0.85 + Math.sin(time * 11 + i) * 0.18;
    }

    const sideOut = Math.min(1, Math.max(0, (stance.position.x - (ROOM.east - 0.2)) / 1.15));
    const frontOut = Math.min(1, Math.max(0, (stance.position.z - (ROOM.front - 0.2)) / 1.4));
    const outside = outsideShell ? 1 : Math.max(sideOut, frontOut);
    const hallFog = scene.fog;
    if (hallFog instanceof Fog && scene.background instanceof Color) {
      hallFog.color.copy(indoorFog).lerp(outdoorFog, outside);
      hallFog.near = 8 + (32 - 8) * outside;
      hallFog.far = 18 + (185 - 18) * outside;
      scene.background.copy(hallFog.color);
    }

    if (!reducedMotion()) {
      const ripple = waterMaps[0];
      const glint = waterMaps[1];
      if (ripple) {
        ripple.offset.y = time * 0.03;
      }
      if (glint) {
        glint.offset.y = -time * 0.012;
      }
    }

    // Pet: brief head lean + body tip while wings flap from a click.
    if (job?.kind !== "arrive" && job?.kind !== "send" && !carrying) {
      const petSpan = reducedMotion() ? 120 : 1100;
      const petLeft = Math.max(0, petUntil - now);
      const petK = petLeft > 0 ? Math.sin((petLeft / petSpan) * Math.PI) : 0;
      bird.head.rotation.x = -0.42 * petK;
      bird.head.rotation.z = 0.28 * petK;
      raven.rotation.z = 0.16 * petK;
      raven.rotation.x = -0.1 * petK;
    }

    if (drinkBegan !== 0) {
      const pose = drinkPose(now - drinkBegan, reducedMotion() ? 0 : DRINK_LIFT_MS);
      camera.getWorldPosition(mouthAt);
      camera.getWorldDirection(mouthAim);
      mouthAt.addScaledVector(mouthAim, 0.42);
      mouthAt.y -= 0.06;
      const home = deskPoint(MUG_HOME.x, MUG_HOME.y, MUG_HOME.z);
      mug.position.set(
        home.x + (mouthAt.x - home.x) * pose.lift,
        home.y + (mouthAt.y - home.y) * pose.lift,
        home.z + (mouthAt.z - home.z) * pose.lift,
      );
      // Positive X tips the open rim toward the sitter/camera so beer and foam stay in view.
      const tipX = 1.45 * pose.lift;
      const tipZ = -0.4 * pose.lift;
      mug.rotation.set(tipX, writing.yaw, tipZ);
      // Liquid lags the tip a little so beer reads as flowing; foam slides toward the drinking rim.
      liquid.rotation.set(-tipX * 0.4, 0, -tipZ * 0.4);
      foam.position.x = -0.04 * pose.lift;
      foam.position.z = 0.06 * pose.lift;
      foam.position.y = foamBaseY + Math.sin(time * 14) * 0.006 * pose.lift;
      if (pose.gulp && !drinkSipped) {
        drinkSipped = true;
        beerLevel = Math.max(0.22, beerLevel - 0.38);
        fitBeer();
        hooks.onSip();
      }

      if (pose.drunk) {
        drunkUntil = now + DRINK_MS;
        drinkBegan = 0;
        drinkSipped = false;
        const rested = deskPoint(MUG_HOME.x, MUG_HOME.y, MUG_HOME.z);
        mug.position.set(rested.x, rested.y, rested.z);
        mug.rotation.set(0, writing.yaw, 0);
        liquid.rotation.set(0, 0, 0);
        foam.position.set(0, foamBaseY, 0);
      }
    } else {
      const home = deskPoint(MUG_HOME.x, MUG_HOME.y, MUG_HOME.z);
      mug.position.set(home.x, home.y, home.z);
      mug.rotation.set(0, writing.yaw, 0);
      liquid.rotation.set(0, 0, 0);
      if (!reducedMotion()) {
        foam.position.set(
          Math.sin(time * 2.1) * 0.004,
          foamBaseY + Math.sin(time * 3) * 0.005,
          Math.cos(time * 1.7) * 0.003,
        );
      } else {
        foam.position.set(0, foamBaseY, 0);
      }
    }

    // The clock runs straight. The leaves ease, the same way the front door does, so the swing does not jerk.
    const openStep = reducedMotion()
      ? Math.abs(windowGoal - windowRaw)
      : Math.min(Math.abs(windowGoal - windowRaw), dt / 0.55);
    if (windowRaw < windowGoal) {
      windowRaw += openStep;
    } else if (windowRaw > windowGoal) {
      windowRaw -= openStep;
    }
    windowOpen = reducedMotion() ? windowRaw : smoothstep(windowRaw);

    // Hinge yaw opens each sash outward, toward +x. It is not the eye heading.
    // A placed copy uses the same swing.
    setGlassOpen(windowRoot, windowOpen);
    scene.getObjectByName("saved-yard")?.traverse((node) => {
      if (node.userData.glassDoor === true) {
        setGlassOpen(node, windowOpen);
      }
    });
    const doorStep = reducedMotion() ? 1 : Math.min(Math.abs(frontDoorGoal - frontDoorRaw), dt / 0.95);
    if (frontDoorRaw < frontDoorGoal) {
      frontDoorRaw += doorStep;
    } else if (frontDoorRaw > frontDoorGoal) {
      frontDoorRaw -= doorStep;
    }
    frontDoorOpen = reducedMotion() ? frontDoorRaw : smoothstep(frontDoorRaw);
    if (outsideShell) {
      swingPlaced(frontDoorOpen);
    } else if (frontLeaf) {
      frontLeaf.rotation.y = 1.5 * frontDoorOpen;
    }
    // The panes fade out as the sashes swing open, so an open sash does not lay a pale translucent
    // band across the window view. From inside the recess the open leaf cannot be edge-on.

    const swimming = now < drunkUntil && !reducedMotion();
    stage.classList.toggle("is-hazy", swimming);
    if (swimming && wave) {
      const age = DRINK_MS - (drunkUntil - now);
      const amp = Math.min(smoothstep(age / 900), smoothstep((drunkUntil - now) / 900));
      const f1 = (0.009 + Math.sin(time * 0.65) * 0.0035) * amp;
      const f2 = (0.016 + Math.cos(time * 0.5) * 0.004) * amp;
      wave.setAttribute("baseFrequency", f1.toFixed(4) + " " + f2.toFixed(4));
      stage.style.filter = "url(#hall-wave)";
    } else if (stage.style.filter) {
      stage.style.filter = "";
    }

    updateScrollPop(dt);
    updateHoverGlow(dt);
    frameEyes(dt, time);
    if (shot === "page") {
      const blink = Math.floor(time * 2) % 2 === 0;
      if (blink !== inkBlink) {
        inkBlink = blink;
        paintInk(blink);
      }
    }
    updateTip();
    markFeet();
    hooks.onFrame();
    tickSavedWater(reducedMotion() ? 0 : time);
    tickSavedGlow(time, reducedMotion());
    // The patio looks down the valley, and the start screen looks at the door.
    // One moon cannot sit in both of those views, so the patio view moves it.
    if (shot === "window" && stance.position.x > ROOM.east - 0.2) {
      showPatioMoon(scene);
    } else if (placedDoor) {
      aimNightMoon(scene, placedDoor);
    } else {
      showBuiltMoon(scene);
    }
    renderer.render(scene, camera);
  });

  const preview = new URLSearchParams(window.location.search);
  const draftCount = Number(preview.get("drafts") ?? "0");
  if (draftCount > 0) {
    const count = Math.min(24, draftCount);
    setScrolls(
      Array.from({ length: count }, (_, index) => ({
        id: (index + 1).toString(16).padStart(32, "b"),
        title: "Draft " + String(index + 1),
      })),
    );
  }
  const shotName = preview.get("shot");
  // After mountHall returns and the desk boot settles, so onView can touch the hall API
  // and a signed-out goGate does not cancel the walk.
  window.setTimeout(() => {
    if (shotName && shotName !== "front" && shotName !== "gate" && shotName !== "smoke") {
      introduced = true;
      delete document.body.dataset.arrival;
    }
    if (shotName === "front" || shotName === "gate") {
      void goGate(true);
    } else if (shotName === "smoke") {
      void goGate(true).then(() => {
        stance.position.set(FRONT_DOOR_X - 1.8, 0, ROOM.front + 6.2);
        stance.rotation.y = yawToFace(
          { x: FRONT_DOOR_X - 1.8, z: ROOM.front + 6.2 },
          { x: 0.05, z: ROOM.back - 0.4 },
        );
        pitch = -0.22;
        camera.fov = 58;
        camera.updateProjectionMatrix();
        snap = true;
      });
    } else if (shotName === "start" || shotName === "stand") {
      void goStart();
    } else if (shotName === "shelf") {
      void goShelf();
    } else if (shotName === "overhead") {
      void yardReady.then(() => {
        shot = "overhead";
        const over = deskPoint(0, 0, SCROLL_AT.z);
        stance.position.set(over.x, 0, over.z);
        stance.rotation.y = writing.yaw;
        snap = true;
        vignette.visible = false;
        floorEdge.visible = false;
        scene.traverse((object) => {
          if (object.userData.lid === true) {
            object.visible = false;
          }
        });
      });
    } else if (shotName === "table" || shotName === "empty-table") {
      void goTable();
    } else if (shotName === "coins") {
      void goTable().then(() => {
        // Stagger so a preview still can catch several coins mid-arc.
        for (const [i, coin] of coins.entries()) {
          window.setTimeout(() => {
            flipCoin(coin);
          }, i * 70);
        }
      });
    } else if (shotName === "raven-pet") {
      void goTable().then(() => {
        flapWings();
      });
    } else if (shotName === "mug") {
      void goTable().then(() => {
        drink();
      });
    } else if (shotName === "opening") {
      windowGoal = 0.45;
    } else if (shotName === "porch") {
      void goWindow().then(() => {
        const edge = { x: PORCH_OUTER_X + 0.9, z: WINDOW_Z };
        stance.position.set(edge.x, 0, edge.z);
        stance.rotation.y = yawToFace(edge, { x: edge.x + 36, z: WINDOW_Z + 14 });
        pitch = 0.04;
        camera.fov = 58;
        camera.updateProjectionMatrix();
        snap = true;
      });
    } else if (shotName === "porch-back") {
      void goWindow().then(() => {
        stance.rotation.y = yawToFace(windowStand, doorThreshold);
      });
    } else if (shotName === "lantern") {
      void goWindow().then(() => {
        const stand = { x: lanternAt.x - 0.72, z: lanternAt.z + 0.48 };
        stance.position.set(stand.x, 0, stand.z);
        stance.rotation.y = yawToFace(stand, lanternAt);
      });
    } else if (shotName === "porch-left" || shotName === "porch-right") {
      void goWindow().then(() => {
        const outward = yawToFace(windowStand, windowLook);
        stance.rotation.y = outward + (shotName === "porch-left" ? 0.95 : -0.95);
      });
    }
  }, 120);

  /**
   * Walks to the place a guide step describes.
   *
   * `place` is the guide stop. Returns a promise that settles when the walk
   * ends or a newer step replaces it. A newer step replaces this walk. The
   * door arrival is left to finish first. The table lens looks down and the
   * shelf lens pulls back, so those framings wait until the feet arrive.
   * Comes in from the porch through the glass, or through the front-door
   * entry when the visitor is still outside.
   */
  async function showGuide(place: GuidePlace): Promise<void> {
    const ticket = ++guideTicket;
    while (scripted && guideMoveId === 0 && ticket === guideTicket) {
      await wait(40);
    }
    if (ticket !== guideTicket) {
      return;
    }

    const token = ++moveToken;
    const mine = ++guideMoveId;
    scripted = true;
    try {
      stopCrickets();
      await yardReady;
      if (token !== moveToken) {
        return;
      }

      const frontOutside = stance.position.z > ROOM.front + 0.2;
      const sideOutside = stance.position.x > ROOM.east - 0.2;
      if (!outsideShell && sideOutside && !frontOutside) {
        // Back from the patio walks in through the glass doors. The guide does
        // that same return, and does not use the front-door entry.
        shot = "stand";
        gazePitch = null;
        const exit = patioWalk();
        if (!(await waitForGlassOpen(token))) {
          return;
        }
        await beginWalk(exit.via.x, exit.via.z, restPoint.x, restPoint.z);
        if (token !== moveToken) {
          return;
        }
        windowGoal = 0;
        setView("start");
        await beginWalk(restPoint.x, restPoint.z, standLook.x, standLook.z);
        if (token !== moveToken) {
          return;
        }
      } else if (!outsideShell && frontOutside) {
        if (!(await playDoorEntry(token))) {
          return;
        }
      } else if (outsideShell && placedDoor) {
        if (!(await playPlacedEntry(token))) {
          return;
        }
      } else if (!(await enterHallIfNeeded(token))) {
        return;
      }
      if (token !== moveToken) {
        return;
      }

      windowGoal = 0;
      gazePitch = null;
      const walk = guideWalk(place);
      setView(walk.view);
      // The destination view can show during the walk. Its lens waits.
      if (walk.view === "shelf" || walk.view === "table") {
        shot = "stand";
      }
      const stand = walk.frame === "desk" ? deskPoint(walk.stand.x, 0, walk.stand.z) : walk.stand;
      const look = walk.frame === "desk" ? deskPoint(walk.look.x, 0, walk.look.z) : walk.look;
      await beginWalk(stand.x, stand.z, look.x, look.z);
      if (token !== moveToken) {
        return;
      }

      if (walk.view === "shelf") {
        shot = "shelf";
      } else if (walk.view === "table") {
        shot = "table";
      }
    } finally {
      if (guideMoveId === mine) {
        guideMoveId = 0;
      }
      if (token === moveToken) {
        scripted = false;
      }
    }
  }

  /**
   * Stops the guide walk so the room can be clicked again.
   *
   * Takes no parameters. Returns nothing. Bumps the guide ticket. When no
   * guide walk is running, leaves the hall as it is. Otherwise cancels the
   * move, clears the covering light, shuts the front door goal, and resolves
   * a walk that is still in progress.
   */
  function cancelGuide(): void {
    guideTicket += 1;
    if (guideMoveId === 0) {
      return;
    }

    // A newer token cancels the walk, the fade, and any wait still in flight.
    moveToken += 1;
    guideMoveId = 0;
    scripted = false;
    entryFade += 1;
    const cover = entryLight();
    if (cover) {
      cover.style.opacity = "0";
    }
    frontDoorGoal = 0;
    if (job?.kind === "walk") {
      const previous = job;
      job = null;
      previous.resolve();
    }
  }

  return {
    setScrolls,
    carry,
    presentDraft,
    browse,
    goGate,
    setGateOpen,
    shelveOpen,
    shelfHasRoom,
    /**
     * Sets the title on the open scroll.
     *
     * `title` is the new title. Returns nothing. Does nothing when no scroll
     * is open. Otherwise stores the title on that scroll. Does not repaint
     * the shelf tip until the next hover.
     */
    renameOpen(title: string) {
      if (openScroll) {
        openScroll.title = title;
      }
    },
    /**
     * True while the visitor is picking a cubby.
     *
     * Takes no parameters. Returns whether a cubby choice is open. Does not
     * change the choice.
     */
    choosingShelf() {
      return pickingCubby;
    },
    /**
     * Cancels the cubby pick, if one is waiting.
     *
     * Takes no parameters. Returns nothing. Calls the cancel handler when a
     * choice is waiting. Does nothing otherwise.
     */
    cancelShelve() {
      cancelChoice?.();
    },
    /**
     * True when the open scroll is rolled and sealed.
     *
     * Takes no parameters. Returns the sealed-rest flag. Does not change the
     * scroll.
     */
    sealed() {
      return sealedRest;
    },
    rollAndSeal,
    deliverScroll,
    finishSend,
    setInk,
    scrollInk,
    readPage,
    placeSealed,
    breakSeal,
    leavePage,
    handToRaven,
    arrive,
    drink,
    /**
     * True until the current drink wears off.
     *
     * Takes no parameters. Returns whether the drink clock is still running.
     * Does not move the mug.
     */
    drinking() {
      return performance.now() < drunkUntil;
    },
    scrollRect,
    emptyAnchor,
    setWriting,
    /**
     * The current hall view.
     *
     * Takes no parameters. Returns the view. Does not change the stance.
     */
    view() {
      return view;
    },
    /**
     * True while a scripted walk or carry is in progress.
     *
     * Takes no parameters. Returns the scripted flag. Does not cancel the
     * move.
     */
    busy() {
      return scripted;
    },
    /**
     * The id of the scroll lying open on the table, or empty when none is.
     *
     * Takes no parameters. Returns that id, or an empty string. Does not
     * change the scroll.
     */
    openId() {
      return openScroll && openScroll.place === "table" ? openScroll.id : "";
    },
    /**
     * Listener position, facing, and how far the mix is outdoors, at the
     * front, and on the porch.
     *
     * Takes no parameters. Returns the ear pose and mix. The height includes
     * the neck. Does not move the stance.
     */
    ear() {
      const yaw = stance.rotation.y;
      const onPorch = Math.min(1, Math.max(0, (stance.position.x - (ROOM.east - 0.15)) / 1.1));
      const atFront = Math.min(1, Math.max(0, (stance.position.z - (ROOM.front - 0.1)) / 1.5));
      const mix = outsideEarMix(atFront, onPorch, windowOpen);
      return {
        x: stance.position.x,
        y: stance.position.y + neck.position.y,
        z: stance.position.z,
        fx: -Math.sin(yaw),
        fy: 0,
        fz: -Math.cos(yaw),
        outdoors: mix.outdoors,
        front: mix.front,
        porch: mix.porch,
      };
    },
    /**
     * True when a scroll is open on the table.
     *
     * Takes no parameters. Returns whether an open scroll is on the table.
     * Does not change the scroll.
     */
    hasScroll() {
      return openScroll !== null && openScroll.place === "table";
    },
    showGuide,
    cancelGuide,
    goStart,
    removeOpen,
  };
}
