import type { PerspectiveCamera } from "three";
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

// Matches hall-frame frontStand: outside the front door, looking in, at eye height.
export const BUILDER_START: FlyState = {
  x: 0,
  y: 1.7,
  z: 10.5,
  yaw: 0,
  pitch: -0.15,
};

/** Limits a number to a closed range. The look pitch and the yard edges both use it. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Turns the camera from a pointer drag, and keeps the pitch inside the look limit so
 * the view cannot flip over.
 */
export function lookFromDrag(state: FlyState, dx: number, dy: number): FlyState {
  return {
    ...state,
    yaw: state.yaw - dx * LOOK_SENSITIVITY,
    pitch: clamp(state.pitch - dy * LOOK_SENSITIVITY, -PITCH_LIMIT, PITCH_LIMIT),
  };
}

const ORBIT_PITCH_MIN = -1.05;
const ORBIT_PITCH_MAX = -0.12;

/**
 * The ground point the camera is looking at. A view that is not aimed down uses a
 * point ahead of the camera, so orbit and pan still have a center.
 */
export function focusPoint(state: FlyState): { x: number; y: number; z: number } {
  const cosPitch = Math.cos(state.pitch);
  const dx = -Math.sin(state.yaw) * cosPitch;
  const dy = Math.sin(state.pitch);
  const dz = -Math.cos(state.yaw) * cosPitch;
  if (dy < -0.05) {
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
 */
export function orbitFromDrag(state: FlyState, dx: number, dy: number): FlyState {
  const focus = focusPoint(state);
  const distance = Math.hypot(state.x - focus.x, state.y - focus.y, state.z - focus.z);
  const turned = lookFromDrag(state, dx, dy);
  const pitch = clamp(turned.pitch, ORBIT_PITCH_MIN, ORBIT_PITCH_MAX);
  const cosPitch = Math.cos(pitch);
  const lookX = -Math.sin(turned.yaw) * cosPitch;
  const lookY = Math.sin(pitch);
  const lookZ = -Math.cos(turned.yaw) * cosPitch;
  return {
    x: focus.x - lookX * distance,
    y: Math.max(0.45, focus.y - lookY * distance),
    z: focus.z - lookZ * distance,
    yaw: turned.yaw,
    pitch,
  };
}

/**
 * Slides the camera sideways and forward without changing its height. The slide grows
 * with distance, so a far view can still cross the yard.
 */
export function panFromDrag(state: FlyState, dx: number, dy: number): FlyState {
  const focus = focusPoint(state);
  const distance = Math.hypot(state.x - focus.x, state.y - focus.y, state.z - focus.z);
  const meters = Math.max(0.012, distance * 0.0018);
  const sin = Math.sin(state.yaw);
  const cos = Math.cos(state.yaw);
  const rightX = cos;
  const rightZ = -sin;
  const forwardX = -sin;
  const forwardZ = -cos;
  return {
    ...state,
    x: state.x - rightX * dx * meters - forwardX * dy * meters,
    z: state.z - rightZ * dx * meters - forwardZ * dy * meters,
  };
}

/**
 * Moves horizontally along the way the camera faces. Diagonal movement keeps the speed
 * of a single key, and an idle call returns the same state so the frame can skip the
 * camera update.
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
  return {
    ...state,
    x: state.x + (x / length) * distance,
    z: state.z + (z / length) * distance,
  };
}

/**
 * Flies along the look direction, plus rise and sink, and stays above the lowest
 * ground. An idle call returns the same state.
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
 * Places the camera seven meters from a target, unless a distance is given, along the
 * current heading and pitched slightly down. The yard stays turned the way it was.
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
    x: target.x - lookX * distance,
    y: Math.max(0.45, target.y - lookY * distance),
    z: target.z - lookZ * distance,
    yaw,
    pitch,
  };
}

/**
 * Flips a wheel delta so down and up move the camera the opposite way from before.
 * A wheel that did not move stays zero. Other camera controls keep their own signs.
 */
export function invertedWheelDelta(deltaY: number): number {
  return deltaY === 0 ? 0 : -deltaY;
}

/**
 * Steps the camera forward or back along its look. A wheel that did not move returns
 * the same state.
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
 * misses the ground. Zooming in stops 1.6 meters short of that point, and zooming out
 * stops once the point is two and a half yard widths away.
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
 * Writes a pose onto the camera. Yaw is applied before pitch, and roll stays level, so
 * looking up does not tilt the horizon.
 */
export function applyFly(camera: PerspectiveCamera, state: FlyState): void {
  camera.position.set(state.x, state.y, state.z);
  camera.rotation.order = "YXZ";
  camera.rotation.y = state.yaw;
  camera.rotation.x = state.pitch;
  camera.rotation.z = 0;
}

/**
 * Fog and camera distances taken from the yard width. The fog starts one width out and
 * is thick by six, and the camera still draws a little past the fog.
 */
export function yardSight(span: number): { near: number; far: number; cameraFar: number } {
  return { near: span, far: span * 6, cameraFar: span * 8 };
}

const YARD_MARGIN = 8;

/**
 * Holds the camera over the yard, with a margin past the terrain edge, so a pan or a
 * flight cannot leave the map.
 */
export function holdOverYard(state: FlyState): FlyState {
  const span = TERRAIN_N * TERRAIN_STEP;
  return {
    ...state,
    x: clamp(state.x, TERRAIN_X0 - YARD_MARGIN, TERRAIN_X0 + span + YARD_MARGIN),
    z: clamp(state.z, TERRAIN_Z0 - YARD_MARGIN, TERRAIN_Z0 + span + YARD_MARGIN),
  };
}
