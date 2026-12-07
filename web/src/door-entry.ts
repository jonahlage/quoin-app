import { placedPoint } from "./hall-frame.ts";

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
 */
export function isSwingingDoor(type: string): boolean {
  return SWINGING_DOORS.has(type);
}

/**
 * The first entrance in the layout, including the cabin door wall. Later doors
 * stay scenery, and a layout with none of them keeps the built-in door.
 */
export function findPlacedDoor(pieces: readonly PlacedDoor[]): PlacedDoor | null {
  return pieces.find((piece) => isSwingingDoor(piece.type)) ?? null;
}

/**
 * Where to stand so the placed door is in front of the visitor, and the point
 * to look at. Forward is the piece's local -z, the same facing the hall uses,
 * so yaw 0 stands toward -z.
 */
export function doorApproach(
  position: readonly [number, number, number],
  yaw: number,
  reach = 2.2,
): { stand: { x: number; z: number }; look: { x: number; z: number } } {
  const distance = reach > 0 ? reach : 0;
  return {
    stand: placedPoint({ x: position[0], z: position[2] }, yaw, { x: 0, z: -distance }),
    look: { x: position[0], z: position[2] },
  };
}

/**
 * The leaf's yaw for an open amount from shut (0) to fully open (1). Values
 * outside that range clamp, so a late frame cannot spin the door past the swing.
 */
export function doorLeafYaw(open: number): number {
  const t = Math.min(1, Math.max(0, open));
  return DOOR_SWING * t;
}

/**
 * Both glass leaves. The left leaf yaws outward with the single door, and the
 * right leaf yaws the other way, so the pair opens instead of one porch leaf.
 */
export function glassLeafYaw(open: number): { left: number; right: number } {
  const yaw = doorLeafYaw(open);
  return { left: yaw, right: yaw === 0 ? 0 : -yaw };
}

/**
 * Puts the hinge on the model's left edge and shifts the mesh back by the same
 * amount, so the door stays where it was placed while the yaw swings that edge.
 */
export function hingePlacement(minX: number): { hinge: number; mesh: number } {
  if (!Number.isFinite(minX)) {
    return { hinge: 0, mesh: 0 };
  }
  return { hinge: minX, mesh: -minX };
}

/**
 * Which of the built shell and the handmade room is visible. They are never
 * both on: the room appears only after the light has covered the swap.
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
 */
export function canCross(light: number): boolean {
  return light >= 1;
}
