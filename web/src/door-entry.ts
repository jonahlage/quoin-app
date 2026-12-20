import { FRONT_DOOR_X, placedPoint, ROOM } from "./hall-frame.ts";

/**
 * A piece the layout saved. Only the transform the door entry needs.
 */
export type PlacedDoor = {
  type: string;
  position: readonly [number, number, number];
  rotation: readonly [number, number, number];
  scale: readonly [number, number, number];
};

/**
 * Door pieces that can swing. The cabin kit's only door is twelf-door, labeled
 * as a door wall. Other door walls stay part of the shell.
 */
const SWINGING_DOORS = new Set(["town-door", "twelf-door", "saltwind-door", "elleta-door", "village-door"]);

/**
 * How far the built-in front leaf yaws when it is fully open, in radians.
 * The placed door uses the same swing.
 */
export const DOOR_SWING = 1.5;

/**
 * True when this catalog id is an entrance. The cabin door wall counts. A camp
 * or village door wall does not, and neither does a piece that is not a door.
 *
 * `type` is the catalog id. Returns true only for the swinging door ids.
 * Does not look at the layout.
 */
export function isSwingingDoor(type: string): boolean {
  return SWINGING_DOORS.has(type);
}

/**
 * The first entrance in the layout, including the cabin door wall. Later doors
 * stay scenery, and a layout with none of them keeps the built-in door.
 *
 * `pieces` is the saved layout, in order. Returns the first swinging door, or
 * null when the yard has none. Does not change the pieces.
 */
export function findPlacedDoor(pieces: readonly PlacedDoor[]): PlacedDoor | null {
  return pieces.find((piece) => isSwingingDoor(piece.type)) ?? null;
}

/**
 * How far the arrival camera stands in front of a door. Far enough that the
 * door and the entrance have room around them, and the path still sits in
 * the lower frame.
 */
export const DOOR_VIEW_REACH = 12;

/**
 * Hall pitch for that arrival. Positive looks down, so the stepping stones
 * sit in the lower frame instead of under the camera.
 */
export const DOOR_VIEW_PITCH = 0.12;

/**
 * The built-in front door, used when the yard has no placed entrance. Yaw π
 * faces the path, the same turn as the front leaf's group.
 */
export const fallbackFrontDoor = {
  position: [FRONT_DOOR_X, 0, ROOM.front] as const,
  yaw: Math.PI,
};

/**
 * Where to stand so the placed door is in front of the visitor, and the point
 * to look at. Forward is the piece's local -z, the same facing the hall uses,
 * so yaw 0 stands toward -z.
 *
 * `position` is the door's world transform. `yaw` is its floor heading.
 * `reach` is how far in front of the door to stand, and defaults to 2.2.
 * A reach of 0 or less stands on the door itself. Returns the stand and the
 * look point on the floor. Does not move the camera.
 */
export function doorApproach(
  position: readonly [number, number, number],
  yaw: number,
  reach = 2.2,
): { stand: { x: number; z: number }; look: { x: number; z: number } } {
  const distance = reach > 0 ? reach : 0;
  return {
    // Local -z is the door's front, so a negative local z stands the visitor
    // on the path side of the leaf.
    stand: placedPoint({ x: position[0], z: position[2] }, yaw, { x: 0, z: -distance }),
    look: { x: position[0], z: position[2] },
  };
}

/**
 * The pulled-back arrival in front of a door, facing it. A placed entrance
 * uses its own position and yaw. The built-in front door is the fallback.
 *
 * `position` is the door's world transform. `yaw` is its floor heading.
 * Returns the stand DOOR_VIEW_REACH metres in front of the door, and the
 * look point on the door. Does not set the camera pitch.
 */
export function doorView(
  position: readonly [number, number, number],
  yaw: number,
): { stand: { x: number; z: number }; look: { x: number; z: number } } {
  return doorApproach(position, yaw, DOOR_VIEW_REACH);
}

/**
 * The leaf's yaw for an open amount from shut (0) to fully open (1). Values
 * outside that range clamp, so a late frame cannot spin the door past the swing.
 *
 * `open` is how far the leaf has swung, 0 shut and 1 fully open. Returns the
 * yaw in radians, from 0 to DOOR_SWING. Does not turn a mesh.
 */
export function doorLeafYaw(open: number): number {
  const t = Math.min(1, Math.max(0, open));
  return DOOR_SWING * t;
}

/**
 * Both glass leaves. The left leaf yaws outward with the single door, and the
 * right leaf yaws the other way, so the pair opens instead of one porch leaf.
 *
 * `open` is how far the pair has swung, 0 shut and 1 fully open. Returns the
 * left and right yaws. The right yaw is 0 when shut, otherwise the opposite
 * of the left, so both free edges swing onto the porch. Does not turn a mesh.
 */
export function glassLeafYaw(open: number): { left: number; right: number } {
  const yaw = doorLeafYaw(open);
  // The right hinge sits on the other jamb. The same sign would swing that
  // leaf into the room, so the pair would not open.
  return { left: yaw, right: yaw === 0 ? 0 : -yaw };
}

/**
 * Puts the hinge on the model's right edge and shifts the mesh back by the same
 * amount, so the door stays where it was placed. The camp door uses this, and a
 * negative swing still carries the latch outward toward local -z.
 *
 * `maxX` is the model's right edge in its own space. Returns the hinge offset
 * and the mesh shift. A non-finite edge returns zeros so a missing bound does
 * not move the piece. Does not create a group.
 */
export function hingePlacement(maxX: number): { hinge: number; mesh: number } {
  if (!Number.isFinite(maxX)) {
    return { hinge: 0, mesh: 0 };
  }
  // The hinge sits on the right edge. Shifting the mesh back by the same
  // amount keeps the closed leaf where the builder dropped it.
  return { hinge: maxX, mesh: -maxX };
}

/**
 * Yaw for a placed leaf. The hinge is on the right, so the sign is opposite the
 * built-in leaf and the free edge still swings outward.
 *
 * `open` is how far the leaf has swung, 0 shut and 1 fully open. Returns the
 * yaw in radians, 0 when shut and -DOOR_SWING when fully open. Does not turn
 * a mesh.
 */
export function placedHingeYaw(open: number): number {
  // A right-hand hinge turns the other way from the built-in left hinge.
  // The free edge still leaves toward local -z, the path side of the door.
  const yaw = -doorLeafYaw(open);
  return yaw === 0 ? 0 : yaw;
}

/**
 * Which of the built shell and the handmade room is visible. They are never
 * both on: the room appears only after the light has covered the swap.
 *
 * `crossed` is true once the covering light has hidden the swap. Returns
 * which of the shell and the room to show. Does not change visibility.
 */
export function entryShows(crossed: boolean): { shell: boolean; room: boolean } {
  if (crossed) {
    return { shell: false, room: true };
  }
  return { shell: true, room: false };
}

/**
 * True when the covering light is fully up, which is the only moment the view
 * may change from the shell to the room.
 *
 * `light` is the overlay opacity, 0 clear and 1 fully covering. Returns true
 * at 1 or above. Does not read the overlay.
 */
export function canCross(light: number): boolean {
  return light >= 1;
}
