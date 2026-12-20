// One heading for the hall. Y is up, the floor is y = 0, and forward is
// local -z. rotation.y is the only yaw: positive turns counter-clockwise
// from above. The shelf is on negative X. The glass doors are on positive X,
// and the porch stand is outside them. Do not build a second sin/cos frame.

/**
 * A point on the floor. Y is up and is not part of a walk target.
 */
export type XZ = {
  x: number;
  z: number;
};

/**
 * A floor point in a placed piece's frame. Forward is local -z, and positive
 * yaw turns counter-clockwise from above, so yaw 0 leaves x and z as they are.
 * The door stand and the writing desk both use this, instead of a second frame.
 *
 * `origin` is the piece on the floor. `yaw` is its heading. `local` is the
 * offset in the piece's frame. Returns the world floor point. Does not move
 * a mesh.
 */
export function placedPoint(origin: XZ, yaw: number, local: XZ): XZ {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return {
    x: origin.x + local.x * c + local.z * s,
    z: origin.z - local.x * s + local.z * c,
  };
}

// Room bounds: the inner faces of the four walls (x west/east, z back/front). The fireplace is on the back wall, the
// shelf on the west wall, the glass doors on the east wall and the front door on the south wall; hall.ts builds
// everything that touches a wall from these. Blueprint living space is about 6.7 x 7.3 m.
export const ROOM = { west: -3.35, east: 3.35, back: -3.0, front: 4.3 };

export const tableCenter = { x: 0, y: 0, z: 0 };
export const shelfStand = { x: -1.5, y: 0, z: -0.05 }; // Follows the rack's SHELF_SHIFT_Z (-0.26). Keeps the
// deeper rack in the shelf view and still walks clear of the chair and table.
export const shelfLook = { x: -4.0, z: -0.21 };
export const tableStand = { x: 0, y: 0, z: 1.38 };
export const tableLook = { x: 0, z: -0.15 };

// Stance 2: just inside the front door, looking toward the table and fireplace (blueprint user position 2).
export const restPoint = { x: 0.05, y: 0, z: 2.55 };
export const standLook = { x: 0.05, z: -1.35 };

// Glass doors on the east wall (centre z WINDOW_Z). Covered side porch runs the length of that wall.
export const WINDOW_Z = -1.45;
export const doorThreshold = { x: ROOM.east - 0.55, z: WINDOW_Z };
// Stance 3: on the covered porch, looking east over the lake. Pulled back from
// the rail so the view is not out at the edge.
export const windowStand = { x: ROOM.east + 1.35, y: 0, z: WINDOW_Z };
export const windowLook = { x: ROOM.east + 72, z: WINDOW_Z - 11 };

// Covered side porch deck (blueprint): full east wall length, out toward the lake. Terrain/river still key off the
// outer edge; PORCH_RADIUS is the east reach used by heightAt clearance.
export const PORCH_DEPTH = 3.45;
export const PORCH_INNER_X = ROOM.east + 0.22;
export const PORCH_OUTER_X = ROOM.east + PORCH_DEPTH;
// The lake-edge rail in front of the glass doors. The patio walk heads here.
export const lakeRail = { x: PORCH_OUTER_X - 0.22, z: WINDOW_Z };
// The east deck continues past the back wall so the porch turns that corner.
export const PORCH_WRAP_Z = ROOM.back - 0.72;
export const PORCH_Z1 = ROOM.front - 0.12;
export const PORCH_CENTER = { x: (PORCH_INNER_X + PORCH_OUTER_X) / 2, z: WINDOW_Z };
export const PORCH_RADIUS = PORCH_DEPTH - 0.15;
// Underside of the porch roof boards — walks stay under the door lintel first.
export const PORCH_ROOF_UNDERSIDE_M = 2.48;

// Front door centred on the south wall (blueprint). The cabin is already there,
// standing at the bottom of the front steps. There is no fly-in and no scene fade.
export const FRONT_DOOR_X = 0;
export const frontThreshold = { x: FRONT_DOOR_X, z: ROOM.front - 0.55 };
export const frontStand = { x: FRONT_DOOR_X, y: 0, z: ROOM.front + 6.2 };
export const frontLook = { x: FRONT_DOOR_X, z: ROOM.front + 0.15 };

/**
 * A lantern flame breathes. The swing stays small so it never strobes.
 *
 * `time` is seconds. `phase` offsets this lantern from the others. Returns a
 * multiplier near 1. Does not change a light.
 */
export function lanternFlicker(time: number, phase: number): number {
  const wobble = Math.sin(time * 5.4 + phase) * 0.045 + Math.sin(time * 8.7 + phase * 1.7) * 0.028;
  return 1 + wobble;
}

/**
 * The visible tongue of the flame. Wider than the light's breath, still short of a strobe.
 *
 * `time` is seconds. `phase` offsets this flame from the others. Returns a
 * signed offset for the tongue. Does not move a mesh.
 */
export function flameDance(time: number, phase: number): number {
  return Math.sin(time * 11 + phase) * 0.18 + Math.sin(time * 17.5 + phase * 1.4) * 0.09;
}

/**
 * Scale for a distant ridge: wide and low, so the skyline is a soft range rather than a spike.
 *
 * `radius` is the ridge's ground size. `height` is its rise. Returns the x, y,
 * and z scale. Does not place a mesh.
 */
export function ridgeScale(radius: number, height: number): { x: number; y: number; z: number } {
  return { x: radius * 1.45, y: height * 0.42, z: radius * 0.85 };
}

/**
 * Trunk and crown sizes for a pine of height h. The trunk radius does not shrink below
 * 0.32.
 *
 * `h` is the pine height. Returns the trunk radius, trunk height, and crown
 * radius. Does not build a tree.
 */
export function pineShape(h: number): { trunkRadius: number; trunkHeight: number; crownRadius: number } {
  return {
    trunkRadius: Math.max(0.32, h * 0.048),
    trunkHeight: h * 0.46,
    crownRadius: h * 0.15,
  };
}

/**
 * One beat of the front-door entry: a step, the swing, or the turn into the room.
 */
export type DoorBeat =
  | { kind: "step"; to: XZ; look: XZ }
  | { kind: "open" }
  | { kind: "enter"; to: XZ; look: XZ }
  | { kind: "turn"; to: XZ; look: XZ }
  | { kind: "shut" }
  | { kind: "stance"; to: XZ; look: XZ };

/**
 * From outside the glass pair: step up to the leaves, swing both outward, walk
 * in, and stop at the interior stance. The front door is the entrance; these
 * beats stay for the glass geometry.
 *
 * Takes no parameters. Returns the beats in order. Does not walk or swing
 * the leaves.
 */
export function glassEntryBeats(): DoorBeat[] {
  const door = { x: ROOM.east, z: WINDOW_Z };
  const outside = { x: ROOM.east + 1.15, z: WINDOW_Z };
  const inward = { x: standLook.x, z: standLook.z };
  return [
    // Stand just outside the pair, looking at the leaves, before they swing.
    { kind: "step", to: outside, look: door },
    { kind: "open" },
    // Walk through to the interior stand, still looking into the room.
    { kind: "enter", to: { x: restPoint.x, z: restPoint.z }, look: inward },
    { kind: "stance", to: { x: restPoint.x, z: restPoint.z }, look: inward },
  ];
}

/**
 * From the night gate: walk to the foot of the steps, then the covering light
 * hides the swing. The old stand sat on the deck and ended in the doorway.
 * The door shuts behind you without a look-back.
 *
 * Takes no parameters. Returns the beats in order. The open beat is where
 * the covering light comes up, so the swing is not seen from the path.
 * Does not walk or swing the leaf.
 */
export function doorEntryBeats(): DoorBeat[] {
  const door = { x: FRONT_DOOR_X, z: ROOM.front };
  // Past the lowest tread (deck 2.55, tread 1.14, half depth 0.21) so the eye stays outside the porch.
  const approach = { x: FRONT_DOOR_X, z: ROOM.front + 4.6 };
  const inward = { x: standLook.x, z: standLook.z };
  return [
    // Stop at the foot of the steps, looking at the door, still off the deck.
    { kind: "step", to: approach, look: door },
    { kind: "open" },
    // After the light covers the swing, walk in to the interior stand.
    { kind: "enter", to: { x: restPoint.x, z: restPoint.z }, look: inward },
    { kind: "stance", to: { x: restPoint.x, z: restPoint.z }, look: inward },
  ];
}

// Bedroom door on the back wall, west of the fireplace — visible, never a walk target.
// Two inches (0.05 m) left of the old centre.
export const BEDROOM_DOOR_X = -2.2;

// The interior front wall is 0.24 thick, centred 0.12 outside ROOM.front, so its outer face is here.
// The stone skin and the timber posts sit further outside, with a gap, so those faces never coincide.
export const FRONT_WALL_OUTER = ROOM.front + 0.24;
export const FRONT_STONE_DEPTH = 0.12;
export const FRONT_POST_DEPTH = 0.28;
export const FRONT_STONE_Z = FRONT_WALL_OUTER + 0.02 + FRONT_STONE_DEPTH / 2;
export const FRONT_POST_Z = FRONT_STONE_Z + FRONT_STONE_DEPTH / 2 + 0.02 + FRONT_POST_DEPTH / 2;

/**
 * Yaw that looks from one floor point toward another. Zero when the points are the same.
 * Forward is -z.
 *
 * `from` is the stand. `to` is the look point. Returns the yaw in radians.
 * Does not turn the camera.
 */
export function yawToFace(from: XZ, to: XZ): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (dx === 0 && dz === 0) {
    return 0;
  }

  return Math.atan2(-dx, -dz);
}

// Overhead on the hall → doors → porch walk. The covered porch roof sits above
// PORCH_ROOF_UNDERSIDE_M; the door lintel is still the lowest thing the head can hit.
// The floor stays y = 0 the whole way: there is no step or slope on this route.
// hall.ts builds that lintel as a 0.2 m beam centred at DOOR_HEAD (2.44) + 0.08.
export const DOOR_LINTEL_M = 2.42;
// Ceiling slab sits at y 3.2 with thickness 0.22 (underside 3.09). Beams hang
// BEAM_HEIGHT 0.32 below that. The walk stays under the door lintel, which is lower.
export const WALK_CLEARANCE_M = DOOR_LINTEL_M;
export const EYE_MARGIN_M = 0.22;
export const EYE_CLAMP_M = WALK_CLEARANCE_M - EYE_MARGIN_M;

// Bird's-eye over the open scroll. Pitch is nearly straight down. The eye stays
// under the door lintel, and the scroll's length fills most of that view.
export const PAGE_EYE_M = 1.92;
export const PAGE_PITCH = 1.48;
export const PAGE_FOV = 42;

// A few millimetres of side-to-side lean, and at most half a degree of roll.
export const SWAY_M = 0.005;
export const SWAY_ROLL = (0.5 * Math.PI) / 180;

/**
 * The camera's current eye height and the side sway left from walking.
 */
export type Gaze = {
  eye: number;
  sway: number;
  roll: number;
  gait: number;
  phase: number;
};

/**
 * Three porch posts: the two ends of the lake edge, and the point halfway between them.
 *
 * `nearZ` and `farZ` are the ends of the lake edge. Returns the three z
 * positions, near, middle, then far. Does not place posts.
 */
export function porchSupportZs(nearZ: number, farZ: number): [number, number, number] {
  return [nearZ, (nearZ + farZ) / 2, farZ];
}

// Just inside the lake rail, so the roof and the rail still frame the valley.
const PORCH_FRAME_INSET = 0.85;

/**
 * The glass-door exit. The via point sits in the opening. The stand is at the
 * railing edge. The look point is the valley. A straight line from the table to
 * the old porch stand crosses the east wall beside the doors.
 *
 * Takes no parameters. Returns the via in the opening, the stand inset from
 * the lake rail, and the valley look. Does not walk.
 */
export function patioWalk(): { via: XZ; stand: XZ; look: XZ } {
  return {
    // The via sits in the opening so the walk does not cut the east wall.
    via: doorThreshold,
    // Inset from the rail so the roof and the rail still frame the valley.
    stand: { x: lakeRail.x - PORCH_FRAME_INSET, z: lakeRail.z },
    look: windowLook,
  };
}

/**
 * Samples the walk from the interior stand, through the glass doors, to the rail.
 * The floor stays at y = 0.
 *
 * Takes no parameters. Returns floor samples from the interior stand, through
 * the opening, to the patio stand. Each sample has floorY 0. Does not move
 * the camera.
 */
export function porchRoute(): Array<{ x: number; z: number; floorY: number }> {
  const exit = patioWalk();
  const points = [restPoint, exit.via, exit.stand];
  const samples: Array<{ x: number; z: number; floorY: number }> = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const from = points[i];
    const to = points[i + 1];
    if (!from || !to) {
      continue;
    }

    for (let step = 0; step <= 12; step += 1) {
      const t = step / 12;
      samples.push({
        x: from.x + (to.x - from.x) * t,
        z: from.z + (to.z - from.z) * t,
        // The hall-to-porch floor is flat. A raised sample would lift the eye
        // toward the lintel.
        floorY: 0,
      });
    }
  }

  return samples;
}

/**
 * Eye height above the floor, never high enough for the head to meet the lintel
 * even if the floor itself were raised.
 *
 * `floorY` is the floor under the feet. `wantEye` is the eye height asked for.
 * Returns the clamped eye height, at least 0.4 and never above EYE_CLAMP_M
 * minus the floor. Does not move the camera.
 */
export function clampedEye(floorY: number, wantEye: number): number {
  return Math.min(wantEye, Math.max(0.4, EYE_CLAMP_M - floorY));
}

/**
 * Camera height: the floor plus the eye height.
 *
 * `floorY` is the floor under the feet. `eye` is the eye height above that
 * floor. Returns the camera Y. Does not move the camera.
 */
export function cameraY(floorY: number, eye: number): number {
  return floorY + eye;
}

/**
 * Smoothstep. Zero slope at both ends, so a move does not start or stop with a jerk.
 *
 * `k` is the raw progress. Values outside 0..1 clamp. Returns the eased
 * progress. Does not move anything.
 */
export function smoothstep(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
}

/**
 * Shortest-angle blend. A raw lerp spins the long way when the headings wrap past pi.
 *
 * `from` and `to` are headings in radians. `k` is the blend, clamped to 0..1.
 * Returns the heading between them on the short arc. Does not turn the camera.
 */
export function blendAngle(from: number, to: number, k: number): number {
  const t = Math.min(1, Math.max(0, k));
  let delta = to - from;
  while (delta > Math.PI) {
    delta -= Math.PI * 2;
  }
  while (delta < -Math.PI) {
    delta += Math.PI * 2;
  }
  return from + delta * t;
}

/**
 * No vertical bob. Side sway and roll ease in with walking speed and back out
 * when the walker stops. Camera Y is only the clamped eye height.
 *
 * `state` is the current gaze. `floorY` is the floor under the feet.
 * `wantEye` is the eye height asked for. `speed` is walking speed. `dt` is
 * the frame time in seconds. `snap` jumps to the target instead of easing.
 * Returns the next gaze. Does not move the camera.
 */
export function stepGaze(
  state: Gaze,
  floorY: number,
  wantEye: number,
  speed: number,
  dt: number,
  snap: boolean,
): Gaze {
  const target = clampedEye(floorY, wantEye);
  const lag = snap ? 1 : 1 - Math.exp(-Math.max(0, dt) / 0.16);
  let eye = snap ? target : state.eye + (target - state.eye) * lag;
  // Even after easing, the eye stays under the lintel if the floor rises.
  eye = Math.min(eye, EYE_CLAMP_M - floorY);
  const moving = speed > 0.15 ? 1 : 0;
  const gaitLag = snap ? 1 : 1 - Math.exp(-Math.max(0, dt) / 0.28);
  const gait = Math.min(1, Math.max(0, state.gait + (moving - state.gait) * gaitLag));
  const phase = state.phase + Math.max(0, speed) * Math.max(0, dt) * 6;
  // Side sway and roll follow the gait. There is no vertical bob, so the
  // camera cannot climb into the lintel while walking.
  const sway = Math.sin(phase) * SWAY_M * gait;
  const roll = Math.sin(phase + 0.4) * SWAY_ROLL * gait;
  return { eye, sway, roll, gait, phase };
}
