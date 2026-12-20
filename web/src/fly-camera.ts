import type { PerspectiveCamera } from "three";
import { doorView, DOOR_VIEW_PITCH, fallbackFrontDoor } from "./door-entry.ts";
import { blendAngle, smoothstep, yawToFace } from "./hall-frame.ts";
import { HEIGHT_MIN, TERRAIN_N, TERRAIN_STEP, TERRAIN_X0, TERRAIN_Z0 } from "./terrain.ts";

/** Where the builder camera stands, and the yaw and pitch it is looking with. */
export type FlyState = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
};

/**
 * Which movement keys are held. Rise and sink can be omitted, because walking on the
 * ground does not use them.
 */
export type FlyKeys = {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  up?: boolean;
  down?: boolean;
};

export const PITCH_LIMIT = 1.15;
const LOOK_SENSITIVITY = 0.004;
const WHEEL_STEP = 0.9;

/** Eye height of the arrival, matching the login gate. */
export const DOOR_VIEW_EYE = 1.68;

/**
 * Builder pose in front of a door, at eye height and pulled back.
 *
 * `position` is the door's world point, `yaw` is the door's facing, and `groundY`
 * is the ground under it, defaulting to 0. Returns a FlyState standing at the
 * door view, looking at the door. Fly pitch is the opposite sign from the hall,
 * so this looks down at the path. Does not move a live camera.
 */
export function doorStartState(
  position: readonly [number, number, number],
  yaw: number,
  groundY = 0,
): FlyState {
  const view = doorView(position, yaw);
  return {
    x: view.stand.x,
    y: groundY + DOOR_VIEW_EYE,
    z: view.stand.z,
    yaw: yawToFace(view.stand, view.look),
    // Hall pitch is positive looking down. The fly camera stores the opposite sign.
    pitch: -DOOR_VIEW_PITCH,
  };
}

/** Opens on the built-in front door until a placed entrance is loaded. */
export const BUILDER_START: FlyState = doorStartState(fallbackFrontDoor.position, fallbackFrontDoor.yaw);

/**
 * Limits a number to a closed range.
 *
 * `value` is the number to hold, and `min` and `max` are the closed ends.
 * Returns `value` when it already sits inside, otherwise the nearer end. The
 * look pitch and the yard edges both use it. Does not change the inputs.
 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Turns the camera from a pointer drag, and keeps the pitch inside the look limit so
 * the view cannot flip over.
 *
 * `state` is the current pose, and `dx` and `dy` are the pointer movement in
 * pixels. Returns a new pose with the same position. Dragging right looks
 * right, and dragging up looks up. Does not write the camera.
 */
export function lookFromDrag(state: FlyState, dx: number, dy: number): FlyState {
  return {
    ...state,
    // Screen x grows to the right, and yaw grows to the left, so the drag is subtracted.
    yaw: state.yaw - dx * LOOK_SENSITIVITY,
    pitch: clamp(state.pitch - dy * LOOK_SENSITIVITY, -PITCH_LIMIT, PITCH_LIMIT),
  };
}

const ORBIT_PITCH_MIN = -1.05;
const ORBIT_PITCH_MAX = -0.12;

/**
 * The ground point the camera is looking at.
 *
 * `state` is the current pose. Returns that ground hit when the view is aimed
 * down far enough, otherwise a point twelve meters ahead. A view that is not
 * aimed down uses the point ahead so orbit and pan still have a center. Does
 * not change the pose.
 */
export function focusPoint(state: FlyState): { x: number; y: number; z: number } {
  const cosPitch = Math.cos(state.pitch);
  // Yaw 0 looks toward -z, matching the hall. Pitch is negative when looking down.
  const dx = -Math.sin(state.yaw) * cosPitch;
  const dy = Math.sin(state.pitch);
  const dz = -Math.cos(state.yaw) * cosPitch;
  if (dy < -0.05) {
    // The ray meets y = 0 at this distance. A hit closer than 0.2 m is treated as
    // missing, so a camera already on the ground still gets a center ahead.
    const t = -state.y / dy;
    if (t > 0.2) {
      return { x: state.x + dx * t, y: 0, z: state.z + dz * t };
    }
  }
  return { x: state.x + dx * 12, y: state.y + dy * 12, z: state.z + dz * 12 };
}

/**
 * Orbits around the ground point at a steady distance, keeps the view looking down,
 * and stays above the ground.
 *
 * `state` is the current pose, and `dx` and `dy` are the pointer movement in
 * pixels. Returns a new pose on the same sphere around the focus. Pitch is
 * held between a steep look-down and a shallow one, so building stays looking
 * at the yard. Does not write the camera.
 */
export function orbitFromDrag(state: FlyState, dx: number, dy: number): FlyState {
  const focus = focusPoint(state);
  const distance = Math.hypot(state.x - focus.x, state.y - focus.y, state.z - focus.z);
  const turned = lookFromDrag(state, dx, dy);
  // Orbit stays looking down. A level or upward pitch would swing the camera under the yard.
  const pitch = clamp(turned.pitch, ORBIT_PITCH_MIN, ORBIT_PITCH_MAX);
  const cosPitch = Math.cos(pitch);
  const lookX = -Math.sin(turned.yaw) * cosPitch;
  const lookY = Math.sin(pitch);
  const lookZ = -Math.cos(turned.yaw) * cosPitch;
  return {
    // Stand opposite the look, at the old distance, so the focus stays put.
    x: focus.x - lookX * distance,
    y: Math.max(0.45, focus.y - lookY * distance),
    z: focus.z - lookZ * distance,
    yaw: turned.yaw,
    pitch,
  };
}

/**
 * Slides the camera sideways and forward without changing its height.
 *
 * `state` is the current pose, and `dx` and `dy` are the pointer movement in
 * pixels. Returns a new pose at the same height, yaw, and pitch. The slide
 * grows with distance, so a far view can still cross the yard. Does not write
 * the camera.
 */
export function panFromDrag(state: FlyState, dx: number, dy: number): FlyState {
  const focus = focusPoint(state);
  const distance = Math.hypot(state.x - focus.x, state.y - focus.y, state.z - focus.z);
  // A close view still moves a little. Farther out, each pixel covers more ground.
  const meters = Math.max(0.012, distance * 0.0018);
  const sin = Math.sin(state.yaw);
  const cos = Math.cos(state.yaw);
  const rightX = cos;
  const rightZ = -sin;
  const forwardX = -sin;
  const forwardZ = -cos;
  return {
    ...state,
    // Dragging right slides the yard left, so the camera moves opposite the pointer.
    x: state.x - rightX * dx * meters - forwardX * dy * meters,
    z: state.z - rightZ * dx * meters - forwardZ * dy * meters,
  };
}

/**
 * Moves horizontally along the way the camera faces.
 *
 * `state` is the current pose, `keys` are the held movement keys, and
 * `distance` is how far this step should travel. Returns a new pose, or the
 * same state when no key is held or the distance is zero, so the frame can
 * skip the camera update. Diagonal movement keeps the speed of a single key.
 * Does not change height.
 */
export function moveFromKeys(state: FlyState, keys: FlyKeys, distance: number): FlyState {
  const sin = Math.sin(state.yaw);
  const cos = Math.cos(state.yaw);
  let x = 0;
  let z = 0;
  if (keys.forward) {
    x += -sin;
    z += -cos;
  }
  if (keys.back) {
    x -= -sin;
    z -= -cos;
  }
  if (keys.right) {
    x += cos;
    z += -sin;
  }
  if (keys.left) {
    x -= cos;
    z -= -sin;
  }
  const length = Math.hypot(x, z);
  if (length < 1e-8 || distance === 0) {
    return state;
  }
  // Normalize so W and D together travel at the same speed as W alone.
  return {
    ...state,
    x: state.x + (x / length) * distance,
    z: state.z + (z / length) * distance,
  };
}

/**
 * Flies along the look direction, plus rise and sink, and stays above the lowest
 * ground.
 *
 * `state` is the current pose, `keys` are the held movement keys including rise
 * and sink, and `distance` is how far this step should travel. Returns a new
 * pose, or the same state when idle. Height is held at least 0.4 m above
 * HEIGHT_MIN. Does not write the camera.
 */
export function flyFromKeys(state: FlyState, keys: FlyKeys, distance: number): FlyState {
  const cosPitch = Math.cos(state.pitch);
  const lookX = -Math.sin(state.yaw) * cosPitch;
  const lookY = Math.sin(state.pitch);
  const lookZ = -Math.cos(state.yaw) * cosPitch;
  const sin = Math.sin(state.yaw);
  const cos = Math.cos(state.yaw);
  let x = 0;
  let y = 0;
  let z = 0;
  if (keys.forward) {
    x += lookX;
    y += lookY;
    z += lookZ;
  }
  if (keys.back) {
    x -= lookX;
    y -= lookY;
    z -= lookZ;
  }
  // Strafe stays level, so A and D do not climb or dive with the pitch.
  if (keys.right) {
    x += cos;
    z += -sin;
  }
  if (keys.left) {
    x -= cos;
    z -= -sin;
  }
  if (keys.up) {
    y += 1;
  }
  if (keys.down) {
    y -= 1;
  }
  const length = Math.hypot(x, y, z);
  if (length < 1e-8 || distance === 0) {
    return state;
  }
  const step = distance / length;
  return {
    ...state,
    x: state.x + x * step,
    y: Math.max(HEIGHT_MIN + 0.4, state.y + y * step),
    z: state.z + z * step,
  };
}

/**
 * Walks horizontally, then sets the camera to eye height on the ground height the
 * caller measured.
 *
 * `state` is the current pose, `keys` are the held movement keys, `distance` is
 * the step, `groundY` is the terrain height under the camera, and `eye` is the
 * eye height, defaulting to 1.65. Returns a new pose at that eye height, held
 * at least 0.4 m above HEIGHT_MIN. Does not sample the terrain itself.
 */
export function walkOnGround(
  state: FlyState,
  keys: FlyKeys,
  distance: number,
  groundY: number,
  eye = 1.65,
): FlyState {
  const moved = moveFromKeys(state, keys, distance);
  return { ...moved, y: Math.max(HEIGHT_MIN + 0.4, groundY + eye) };
}

/**
 * Places the camera a set distance from a target, along the current heading and
 * pitched slightly down.
 *
 * `state` is the current pose, `target` is the world point to look at, and
 * `distance` is how far to stand, defaulting to seven meters. Returns a new
 * pose looking at the target. The yard stays turned the way it was. Height is
 * held at least 0.45 m. Does not write the camera.
 */
export function focusOnTarget(
  state: FlyState,
  target: { x: number; y: number; z: number },
  distance = 7,
): FlyState {
  const pitch = -0.35;
  const yaw = state.yaw;
  const cosPitch = Math.cos(pitch);
  const lookX = -Math.sin(yaw) * cosPitch;
  const lookY = Math.sin(pitch);
  const lookZ = -Math.cos(yaw) * cosPitch;
  return {
    // Stand back along the look so the target sits in front of the camera.
    x: target.x - lookX * distance,
    y: Math.max(0.45, target.y - lookY * distance),
    z: target.z - lookZ * distance,
    yaw,
    pitch,
  };
}

/**
 * Glides from one builder pose to another.
 *
 * `from` and `to` are the start and end poses, and `k` runs from 0 to 1.
 * Returns the eased pose. The move eases in and out, and the turn takes the
 * short way so it does not spin the long way. Does not write the camera.
 */
export function blendFly(from: FlyState, to: FlyState, k: number): FlyState {
  const t = smoothstep(k);
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    z: from.z + (to.z - from.z) * t,
    yaw: blendAngle(from.yaw, to.yaw, t),
    pitch: from.pitch + (to.pitch - from.pitch) * t,
  };
}

/**
 * Flips a wheel delta so down and up move the camera the opposite way from before.
 *
 * `deltaY` is the wheel event's vertical delta. Returns the flipped value, or
 * zero when the wheel did not move. Other camera controls keep their own
 * signs. Does not move the camera.
 */
export function invertedWheelDelta(deltaY: number): number {
  return deltaY === 0 ? 0 : -deltaY;
}

/**
 * Steps the camera forward or back along its look.
 *
 * `state` is the current pose and `deltaY` is the wheel delta. Returns the same
 * state when the wheel did not move, otherwise a pose stepped by WHEEL_STEP
 * along the look. A negative delta moves forward. Does not write the camera.
 */
export function zoomFromWheel(state: FlyState, deltaY: number): FlyState {
  if (deltaY === 0) {
    return state;
  }
  const amount = deltaY < 0 ? WHEEL_STEP : -WHEEL_STEP;
  const cosPitch = Math.cos(state.pitch);
  return {
    ...state,
    x: state.x + -Math.sin(state.yaw) * cosPitch * amount,
    y: state.y + Math.sin(state.pitch) * amount,
    z: state.z + -Math.cos(state.yaw) * cosPitch * amount,
  };
}

/**
 * Moves toward the point under the pointer, or toward the look point when the pointer
 * misses the ground.
 *
 * `state` is the current pose, `deltaY` is the already-flipped wheel delta, and
 * `aim` is the ground point under the pointer, or null. Returns the same state
 * when the wheel did not move, the camera is already on the point, or the zoom
 * has no room left. Zooming in stops 1.6 meters short of that point, and
 * zooming out stops once the point is two and a half yard widths away. Height
 * stays at least 0.45 m. Does not write the camera.
 */
export function zoomToward(
  state: FlyState,
  deltaY: number,
  aim: { x: number; y: number; z: number } | null,
): FlyState {
  if (deltaY === 0) {
    return state;
  }
  const amount = deltaY < 0 ? WHEEL_STEP : -WHEEL_STEP;
  const target = aim ?? focusPoint(state);
  const dx = target.x - state.x;
  const dy = target.y - state.y;
  const dz = target.z - state.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance < 1e-4) {
    return state;
  }
  const reach = TERRAIN_N * TERRAIN_STEP * 2.5;
  // Inward room is how far the camera can still close. Outward room is how far it can still pull back.
  const room = amount > 0 ? distance - 1.6 : reach - distance;
  if (room <= 0) {
    return state;
  }
  const step = Math.min(Math.abs(amount), room) * Math.sign(amount);
  const nextY = state.y + (dy / distance) * step;
  return {
    ...state,
    x: state.x + (dx / distance) * step,
    y: Math.max(0.45, nextY),
    z: state.z + (dz / distance) * step,
  };
}

/**
 * Writes a pose onto the camera.
 *
 * `camera` is the live perspective camera and `state` is the pose to apply.
 * Returns nothing. Yaw is applied before pitch, and roll stays level, so
 * looking up does not tilt the horizon. Changes the camera's position and
 * rotation.
 */
export function applyFly(camera: PerspectiveCamera, state: FlyState): void {
  camera.position.set(state.x, state.y, state.z);
  camera.rotation.order = "YXZ";
  camera.rotation.y = state.yaw;
  camera.rotation.x = state.pitch;
  camera.rotation.z = 0;
}

/**
 * Fog and camera distances taken from the yard width.
 *
 * `span` is the yard width in meters. Returns fog near, fog far, and the
 * camera far plane. The fog starts one width out and is thick by six, and the
 * camera still draws a little past the fog. Does not change a scene.
 */
export function yardSight(span: number): { near: number; far: number; cameraFar: number } {
  return { near: span, far: span * 6, cameraFar: span * 8 };
}

const YARD_MARGIN = 8;

/**
 * Holds the camera over the yard, with a margin past the terrain edge, so a pan or a
 * flight cannot leave the map.
 *
 * `state` is the pose to hold. Returns a pose with x and z clamped to the
 * terrain plus YARD_MARGIN. Height, yaw, and pitch stay as they were. Does not
 * write the camera.
 */
export function holdOverYard(state: FlyState): FlyState {
  const span = TERRAIN_N * TERRAIN_STEP;
  return {
    ...state,
    x: clamp(state.x, TERRAIN_X0 - YARD_MARGIN, TERRAIN_X0 + span + YARD_MARGIN),
    z: clamp(state.z, TERRAIN_Z0 - YARD_MARGIN, TERRAIN_Z0 + span + YARD_MARGIN),
  };
}
