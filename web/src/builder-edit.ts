import { GRID_METERS, snapToGrid, type PlacedPiece } from "./builder-place.ts";
import { blankTerrain, cloneTerrain, heightAt, type Terrain } from "./terrain.ts";

/**
 * A saved yard: the placed pieces, the sculpted ground, and whether the built cabin is
 * showing. Leave cabin out to keep it showing.
 */
export type YardSnapshot = {
  pieces: PlacedPiece[];
  terrain: Terrain;
  cabin?: boolean;
};

const HISTORY_LIMIT = 30;

/**
 * Copy a piece, including its position, rotation, and scale.
 *
 * `piece` is the piece to copy. Returns a new piece whose arrays are not
 * shared, so a later edit does not change a saved one. Does not change the
 * source piece.
 */
function copyPiece(piece: PlacedPiece): PlacedPiece {
  return {
    type: piece.type,
    position: [piece.position[0], piece.position[1], piece.position[2]],
    rotation: [piece.rotation[0], piece.rotation[1], piece.rotation[2]],
    scale: [piece.scale[0], piece.scale[1], piece.scale[2]],
  };
}

/**
 * Move a piece to a ground point.
 *
 * `piece` is the piece, `hit` is the ground point, and `snap` is whether to
 * pull onto the grid, defaulting to true. Returns a copied piece at that
 * point, keeping its height. Without snap the point is kept to a millimeter.
 * Does not change the source piece.
 */
export function movePiece(piece: PlacedPiece, hit: { x: number; z: number }, snap = true): PlacedPiece {
  // Snap pulls onto the half-meter place grid. Without snap, keep a
  // millimeter so a free move still stores a stable point.
  const snapped = snap
    ? snapToGrid(hit.x, hit.z)
    : {
        x: Math.round(hit.x * 1000) / 1000,
        z: Math.round(hit.z * 1000) / 1000,
      };
  return copyPiece({
    ...piece,
    position: [snapped.x, piece.position[1], snapped.z],
  });
}

/**
 * Round a yaw to the nearest step and fold it into half a turn either side of zero.
 *
 * `radians` is the yaw and `step` is the turn step. Returns the snapped yaw.
 * A step that is not greater than zero leaves the yaw as it is. A remainder
 * that is only rounding dust becomes zero, so a full circle lands cleanly.
 * Does not turn a piece.
 */
export function snapRadians(radians: number, step: number): number {
  if (!(step > 0)) {
    return radians;
  }
  const tau = Math.PI * 2;
  const snapped = Math.round(radians / step) * step;
  // Fold into [0, tau) and then into (-pi, pi], so a saved yaw stays near zero.
  let wrapped = ((snapped % tau) + tau) % tau;
  if (wrapped > Math.PI) {
    wrapped -= tau;
  }
  if (Math.abs(wrapped) < 1e-8) {
    return 0;
  }
  return wrapped;
}

/**
 * Turn a piece by one step and snap that yaw onto the same step.
 *
 * `piece` is the piece and `step` is the turn, defaulting to a quarter turn.
 * Returns a copied piece with the new yaw. Pitch and roll stay as they were.
 * Does not change the source piece.
 */
export function turnPiece(piece: PlacedPiece, step = Math.PI / 2): PlacedPiece {
  return copyPiece({
    ...piece,
    rotation: [piece.rotation[0], snapRadians(piece.rotation[1] + step, step), piece.rotation[2]],
  });
}

/**
 * Hold a scale factor between a fifth and eight.
 *
 * `value` is the scale on one axis. Returns the clamped value, so a piece
 * cannot vanish or dwarf the yard. Does not change a piece.
 */
function clampScale(value: number): number {
  return Math.max(0.2, Math.min(8, value));
}

/**
 * Write a gizmo transform back onto a piece.
 *
 * `piece` is the piece, `position`, `rotation`, and `scale` are the gizmo
 * values, and `options` says whether to snap, the yaw step, and the drop
 * height. Returns a copied piece. Position snaps when asked, yaw snaps to
 * the step, scale stays in range, and `dropY` sets the height when the piece
 * should sit on the ground. Does not change the source piece.
 */
export function pieceFromTransform(
  piece: PlacedPiece,
  position: PlacedPiece["position"],
  rotation: PlacedPiece["rotation"],
  scale: PlacedPiece["scale"],
  options: { snap: boolean; rotationStep: number; dropY: number | null },
): PlacedPiece {
  // The gizmo can leave a piece off the grid. Snap when asked, otherwise keep
  // a millimeter, and use dropY only when the piece should sit on the ground.
  const snapped = options.snap
    ? snapToGrid(position[0], position[2])
    : {
        x: Math.round(position[0] * 1000) / 1000,
        z: Math.round(position[2] * 1000) / 1000,
      };
  return copyPiece({
    ...piece,
    position: [snapped.x, options.dropY ?? position[1], snapped.z],
    rotation: [rotation[0], snapRadians(rotation[1], options.rotationStep), rotation[2]],
    scale: [clampScale(scale[0]), clampScale(scale[1]), clampScale(scale[2])],
  });
}

/**
 * Set a piece's height from the ground under it.
 *
 * `piece` is the piece and `terrain` is the sculpted ground. Returns a copied
 * piece whose y is the ground height at its x and z, so a moved piece follows
 * the terrain. Does not change the source piece or the terrain.
 */
export function seatPiece(piece: PlacedPiece, terrain: Terrain): PlacedPiece {
  const y = heightAt(terrain, piece.position[0], piece.position[2]);
  return copyPiece({
    ...piece,
    position: [piece.position[0], y, piece.position[2]],
  });
}

/**
 * Drop one piece from a list.
 *
 * `pieces` is the yard list and `index` is the piece to drop. Returns the
 * other pieces, copied, so one index can be dropped without editing the old
 * list. Does not change the source list.
 */
export function removePiece(pieces: readonly PlacedPiece[], index: number): PlacedPiece[] {
  return pieces.filter((_, item) => item !== index).map(copyPiece);
}

/**
 * Drop every piece that matches.
 *
 * `pieces` is the yard list and `match` is the test for a piece to drop.
 * Returns the pieces that do not match, copied, so a clear can keep the rest
 * without editing the old list. Does not change the source list.
 */
export function removeMatching(
  pieces: readonly PlacedPiece[],
  match: (piece: PlacedPiece) => boolean,
): PlacedPiece[] {
  return pieces.filter((piece) => !match(piece)).map(copyPiece);
}

/**
 * An empty yard: no pieces, flat ground, and the built cabin hidden.
 *
 * Takes no parameters. Returns a new blank snapshot. Does not change the live
 * yard.
 */
export function blankYard(): YardSnapshot {
  return { pieces: [], terrain: blankTerrain(), cabin: false };
}

/**
 * Copy a yard with the built cabin hidden.
 *
 * `snapshot` is the yard. Returns a copy with the cabin hidden, leaving the
 * pieces and ground as they were. Does not change the source snapshot.
 */
export function hideBuiltCabin(snapshot: YardSnapshot): YardSnapshot {
  const copy = copySnapshot(snapshot);
  copy.cabin = false;
  return copy;
}

/**
 * Copy a yard with the built cabin showing again.
 *
 * `snapshot` is the yard. Returns a copy with the cabin showing. Does not
 * change the source snapshot.
 */
export function restoreBuiltCabin(snapshot: YardSnapshot): YardSnapshot {
  const copy = copySnapshot(snapshot);
  copy.cabin = true;
  return copy;
}

const SELECTION_GLOW = 0x3a2818;

/**
 * Add a light warm glow to an emissive color while a piece is selected.
 *
 * `emissive` is the stored color and `selected` is whether the piece is
 * selected. Returns the stored color when it is not selected, so the
 * highlight clears on deselect, or the color with the glow added and clamped
 * per channel. Does not change a material.
 */
export function selectionEmissive(emissive: number, selected: boolean): number {
  const base = emissive & 0xffffff;
  if (!selected) {
    return base;
  }
  /** Adds one glow channel without going past 255. */
  const mix = (channel: number, add: number) => Math.min(255, channel + add);
  const red = mix((base >> 16) & 255, (SELECTION_GLOW >> 16) & 255);
  const green = mix((base >> 8) & 255, (SELECTION_GLOW >> 8) & 255);
  const blue = mix(base & 255, SELECTION_GLOW & 255);
  return (red << 16) | (green << 8) | blue;
}

/**
 * Decide what a yard ray hit.
 *
 * `pieceIndex` is the piece under the pointer, or a negative value for none,
 * and `cabinBodyHit` is whether the ray hit the cabin. Returns `piece` when a
 * piece is under the pointer, otherwise `cabin` on a cabin hit, otherwise
 * `ground`. A piece wins over the cabin. Does not change the selection.
 */
export function builderClickTarget(pieceIndex: number, cabinBodyHit: boolean): "piece" | "cabin" | "ground" {
  if (pieceIndex >= 0) {
    return "piece";
  }
  if (cabinBodyHit) {
    return "cabin";
  }
  return "ground";
}

/** One object a ray found on the move gizmo. */
export type GizmoHit = {
  tag?: string;
  type?: string;
};

/**
 * Whether a ray hits a move handle.
 *
 * `hits` is the objects the ray found on the gizmo. Returns true when any hit
 * is a handle. The long axis lines and the drag plane are only guides, so a
 * click on those still counts as a click on the yard. Does not move a piece.
 */
export function hitsGizmoHandle(hits: readonly GizmoHit[]): boolean {
  return hits.some((hit) => hit.tag !== "helper" && hit.type !== "TransformControlsPlane");
}

/**
 * Decide a yard click.
 *
 * `tilePicked` is whether a palette tile is picked, `pieceIndex` is the piece
 * under the pointer, and `cabinBodyHit` is whether the ray hit the cabin.
 * Returns `place` when a tile is picked, even when that click lands on a
 * build. With nothing picked, a piece or the cabin is selected, and empty
 * ground clears the selection instead of moving it. Does not place or select.
 */
export function builderClickAction(
  tilePicked: boolean,
  pieceIndex: number,
  cabinBodyHit: boolean,
): "place" | "select-piece" | "select-cabin" | "clear" {
  // A picked tile places on the next click, even on a build, so the click
  // does not select the piece under the pointer.
  if (tilePicked) {
    return "place";
  }
  const target = builderClickTarget(pieceIndex, cabinBodyHit);
  if (target === "piece") {
    return "select-piece";
  }
  if (target === "cabin") {
    return "select-cabin";
  }
  return "clear";
}

/**
 * Pick a palette tile, or clear the pick when that same tile is clicked again.
 *
 * `current` is the tile already picked, or null, and `clicked` is the tile
 * just clicked. Returns null when the same tile is clicked again, so the
 * second click does not place a piece, otherwise the clicked tile. Does not
 * place a piece.
 */
export function nextPickedTile<T extends string>(current: T | null, clicked: T): T | null {
  return current === clicked ? null : clicked;
}

/**
 * Add an index to the selection, or remove it when it is already there.
 *
 * `selected` is the current indexes and `index` is the piece just
 * shift-clicked. Returns a new list. Does not change the source list.
 */
export function toggleSelection(selected: readonly number[], index: number): number[] {
  return selected.includes(index) ? selected.filter((item) => item !== index) : [...selected, index];
}

/**
 * The sideways step a duplicate and a paste share.
 *
 * `gridSnap` is whether snap is on. Returns the place grid when snap is on,
 * or half a meter when it is off, which is what a copy already used. Does not
 * move a piece.
 */
export function duplicateStep(gridSnap: boolean): number {
  return gridSnap ? GRID_METERS : 0.5;
}

/**
 * Copy the selected pieces without moving them.
 *
 * `pieces` is the yard list and `indices` is the selection. Returns copies at
 * the same places, so a later paste can place them. Missing indexes are
 * skipped, and the live pieces stay as they were.
 */
export function copiedPieces(pieces: readonly PlacedPiece[], indices: readonly number[]): PlacedPiece[] {
  return duplicatePieces(pieces, indices, 0);
}

/**
 * Place clipboard pieces one step aside so they do not cover the originals.
 *
 * `clipboard` is the copied pieces and `step` is the sideways offset. Returns
 * the stepped copies. The clipboard itself is left unchanged.
 */
export function pastePieces(clipboard: readonly PlacedPiece[], step: number): PlacedPiece[] {
  return duplicatePieces(
    clipboard,
    clipboard.map((_, index) => index),
    step,
  );
}

/**
 * Copy the selected pieces one step along x.
 *
 * `pieces` is the yard list, `indices` is the selection, and `step` is the
 * sideways offset, defaulting to half a meter. Returns the copies, so they do
 * not sit on the originals. Missing indexes are skipped. Does not change the
 * source list.
 */
export function duplicatePieces(
  pieces: readonly PlacedPiece[],
  indices: readonly number[],
  step = 0.5,
): PlacedPiece[] {
  const copies: PlacedPiece[] = [];
  for (const index of indices) {
    const piece = pieces[index];
    if (!piece) {
      continue;
    }
    // Step along x only, so a copy keeps its height, yaw, and size.
    copies.push(
      copyPiece({
        ...piece,
        position: [piece.position[0] + step, piece.position[1], piece.position[2]],
      }),
    );
  }
  return copies;
}

/**
 * Copy a whole yard so a history entry stays put when the live yard changes.
 *
 * `snapshot` is the yard. Returns a deep copy. A missing cabin counts as
 * showing. Does not change the source snapshot.
 */
function copySnapshot(snapshot: YardSnapshot): YardSnapshot {
  return {
    pieces: snapshot.pieces.map(copyPiece),
    terrain: cloneTerrain(snapshot.terrain),
    cabin: snapshot.cabin !== false,
  };
}

/**
 * Append a copy of the current yard and keep only the newest thirty.
 *
 * `history` is the saved yards and `current` is the yard to remember. Returns
 * a new history. Does not change the source history.
 */
export function remember(history: readonly YardSnapshot[], current: YardSnapshot): YardSnapshot[] {
  return [...history.map(copySnapshot), copySnapshot(current)].slice(-HISTORY_LIMIT);
}

/**
 * Take the newest yard off the history.
 *
 * `history` is the saved yards. Returns the remaining history and the yard to
 * restore, or a null snapshot when the history is empty. Does not change the
 * source history.
 */
export function undo(
  history: readonly YardSnapshot[],
): { history: YardSnapshot[]; snapshot: YardSnapshot | null } {
  if (history.length === 0) {
    return { history: [], snapshot: null };
  }
  return {
    history: history.slice(0, -1).map(copySnapshot),
    snapshot: copySnapshot(history[history.length - 1]),
  };
}

/** Undo and redo for the yard. Past is what undo walks, and future is what redo walks. */
export type EditStack = {
  past: YardSnapshot[];
  future: YardSnapshot[];
};

/**
 * An edit history with nothing to undo or redo.
 *
 * Takes no parameters. Returns empty past and future lists. Does not change
 * the yard.
 */
export function emptyStack(): EditStack {
  return { past: [], future: [] };
}

/**
 * Record the current yard for undo and drop redo.
 *
 * `stack` is the edit history and `current` is the yard before the new edit.
 * Returns a new stack. A new edit starts a fresh branch, so redo is cleared.
 * Does not change the source stack.
 */
export function pushEdit(stack: EditStack, current: YardSnapshot): EditStack {
  return { past: remember(stack.past, current), future: [] };
}

/**
 * Put the current yard on the redo stack and return the previous one.
 *
 * `stack` is the edit history and `current` is the live yard. Returns the new
 * stack and the restored yard. When nothing is left to undo, the yard stays
 * and redo is kept. Does not change the source stack.
 */
export function undoEdit(
  stack: EditStack,
  current: YardSnapshot,
): { stack: EditStack; snapshot: YardSnapshot | null } {
  const restored = undo(stack.past);
  if (!restored.snapshot) {
    return { stack: { past: restored.history, future: stack.future.map(copySnapshot) }, snapshot: null };
  }
  // The live yard becomes the redo entry, and the newest past yard is restored.
  return {
    stack: { past: restored.history, future: remember(stack.future, current) },
    snapshot: restored.snapshot,
  };
}

/**
 * Put the current yard on the undo stack and return the next redo entry.
 *
 * `stack` is the edit history and `current` is the live yard. Returns the new
 * stack and the restored yard. When nothing is left to redo, the yard stays
 * and undo is kept. Does not change the source stack.
 */
export function redoEdit(
  stack: EditStack,
  current: YardSnapshot,
): { stack: EditStack; snapshot: YardSnapshot | null } {
  const restored = undo(stack.future);
  if (!restored.snapshot) {
    return { stack: { past: stack.past.map(copySnapshot), future: restored.history }, snapshot: null };
  }
  // The live yard goes back onto undo, and the newest redo yard is restored.
  return {
    stack: { past: remember(stack.past, current), future: restored.history },
    snapshot: restored.snapshot,
  };
}

/**
 * The line when a yard click selects a piece.
 *
 * `count` is how many pieces are selected and `label` is the name of the one
 * piece, or null. Returns the cleared line when none remain, the named or
 * counted line for one piece, or a count for several. Does not change the
 * selection.
 */
export function selectedLine(count: number, label: string | null): string {
  if (count <= 0) {
    return "Selection cleared.";
  }
  if (count === 1) {
    return label ? `${label} selected.` : "1 piece selected.";
  }
  return `${count} pieces selected.`;
}
