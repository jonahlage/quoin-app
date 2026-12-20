import type { PlacedPiece } from "./builder-place.ts";
import {
  FRONT_DOOR_X,
  FRONT_STONE_DEPTH,
  FRONT_STONE_Z,
  PORCH_OUTER_X,
  PORCH_WRAP_Z,
  PORCH_Z1,
  ROOM,
  porchSupportZs,
} from "./hall-frame.ts";
import { WALL_LANTERN_H, WALL_LANTERN_W } from "./wall-lantern.ts";

/**
 * Copies one placed piece so a later edit cannot change the list it came from.
 *
 * `piece` is the placement to copy. Returns a new piece with its own
 * position, rotation, and scale arrays. Does not change `piece`.
 */
function copyPlaced(piece: PlacedPiece): PlacedPiece {
  return {
    type: piece.type,
    position: [piece.position[0], piece.position[1], piece.position[2]],
    rotation: [piece.rotation[0], piece.rotation[1], piece.rotation[2]],
    scale: [piece.scale[0], piece.scale[1], piece.scale[2]],
  };
}

/**
 * One ordinary lantern piece at a fixed spot, with no turn and no extra scale.
 *
 * `type` is the village or trail lantern. `position` is the world point.
 * Returns a new piece facing the default heading at unit scale. Does not
 * add the piece to a yard.
 */
function lanternPiece(
  type: "village-lantern" | "elleta-lantern",
  position: PlacedPiece["position"],
): PlacedPiece {
  return {
    type,
    position: [position[0], position[1], position[2]],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  };
}

/**
 * The lanterns the cabin used to build into the stone, the porch post, and the
 * front rail. Each one is a tray piece, so the builder can select it, drag it,
 * turn it, and delete it.
 *
 * Takes no parameters. Returns the three placements: a village lantern on
 * the front stone, a village lantern on the middle porch post, and a trail
 * lantern on the front rail. Does not add them to a layout. The post and
 * rail heights follow the old sconce size, so the flame still sits where
 * the built lanterns did.
 */
export function autoLanterns(): PlacedPiece[] {
  const postX = PORCH_OUTER_X - 0.22;
  const zMid = porchSupportZs(PORCH_WRAP_Z + 0.28, PORCH_Z1 - 0.28)[1];
  const deckZ1 = ROOM.front + 2.55;
  return [
    // Centred on the stone above the front door, just proud of the face.
    lanternPiece("village-lantern", [FRONT_DOOR_X, 2.58, FRONT_STONE_Z + FRONT_STONE_DEPTH / 2 + 0.015]),
    // Beside the middle porch post, offset by the old sconce half-width.
    lanternPiece("village-lantern", [postX - (0.2 + WALL_LANTERN_W / 2), 1.65, zMid]),
    // On the front rail, lifted so the trail lantern's middle matches the old sconce.
    lanternPiece("elleta-lantern", [-3.32, 1.08 + WALL_LANTERN_H / 2 - 0.03, deckZ1 - 0.1]),
  ];
}

/**
 * Adds the automatic lanterns when this layout has not kept them yet. A layout
 * that already kept them comes back unchanged, so a move or a delete is not
 * replaced the next time the yard is opened.
 *
 * `layout` is the decoded pieces and the lantern flag. Returns a copied
 * piece list and lanterns true. When the flag is already true, the copies
 * come back without the three lanterns. Does not write the layout file.
 */
export function placeAutoLanterns(layout: {
  pieces: readonly PlacedPiece[];
  lanterns: boolean;
}): { pieces: PlacedPiece[]; lanterns: true } {
  const pieces = layout.pieces.map(copyPlaced);
  if (layout.lanterns) {
    return { pieces, lanterns: true };
  }
  return { pieces: [...autoLanterns(), ...pieces], lanterns: true };
}
