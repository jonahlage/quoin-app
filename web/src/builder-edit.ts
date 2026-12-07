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
 * Copies a piece, including its position, rotation, and scale, so a later edit does
 * not change a saved one.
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
 * Moves a piece to a ground point. Snap pulls it onto the grid; without snap the point
 * is kept to a millimeter.
 */
export function movePiece(piece: PlacedPiece, hit: { x: number; z: number }, snap = true): PlacedPiece {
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
 * Rounds a yaw to the nearest step and folds it into half a turn either side of zero.
 * A remainder that is only rounding dust becomes zero, so a full circle lands cleanly.
 */
export function snapRadians(radians: number, step: number): number {
  if (!(step > 0)) {
    return radians;
  }
  const tau = Math.PI * 2;
  const snapped = Math.round(radians / step) * step;
  let wrapped = ((snapped % tau) + tau) % tau;
  if (wrapped > Math.PI) {
    wrapped -= tau;
  }
  if (Math.abs(wrapped) < 1e-8) {
    return 0;
  }
  return wrapped;
}

/** Turns a piece by one step and snaps that yaw onto the same step. */
export function turnPiece(piece: PlacedPiece, step = Math.PI / 2): PlacedPiece {
  return copyPiece({
    ...piece,
    rotation: [piece.rotation[0], snapRadians(piece.rotation[1] + step, step), piece.rotation[2]],
  });
}

/**
 * Holds a scale factor between a fifth and eight, so a piece cannot vanish or dwarf
 * the yard.
 */
function clampScale(value: number): number {
  return Math.max(0.2, Math.min(8, value));
}

/**
 * Writes a gizmo transform back onto a piece. Position snaps when asked, yaw snaps to
 * the step, scale stays in range, and dropY sets the height when the piece should sit
 * on the ground.
 */
export function pieceFromTransform(
  piece: PlacedPiece,
  position: PlacedPiece["position"],
  rotation: PlacedPiece["rotation"],
  scale: PlacedPiece["scale"],
  options: { snap: boolean; rotationStep: number; dropY: number | null },
): PlacedPiece {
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
 * Sets a piece's height from the ground under it, so a moved piece follows the
 * terrain.
 */
export function seatPiece(piece: PlacedPiece, terrain: Terrain): PlacedPiece {
  const y = heightAt(terrain, piece.position[0], piece.position[2]);
  return copyPiece({
    ...piece,
    position: [piece.position[0], y, piece.position[2]],
  });
}

/**
 * Returns the other pieces, copied, so one index can be dropped without editing the
 * old list.
 */
export function removePiece(pieces: readonly PlacedPiece[], index: number): PlacedPiece[] {
  return pieces.filter((_, item) => item !== index).map(copyPiece);
}

/**
 * Returns the pieces that do not match, copied, so a clear can keep the rest without
 * editing the old list.
 */
export function removeMatching(
  pieces: readonly PlacedPiece[],
  match: (piece: PlacedPiece) => boolean,
): PlacedPiece[] {
  return pieces.filter((piece) => !match(piece)).map(copyPiece);
}

/** An empty yard: no pieces, flat ground, and the built cabin hidden. */
export function blankYard(): YardSnapshot {
  return { pieces: [], terrain: blankTerrain(), cabin: false };
}

/**
 * Copies a yard with the built cabin hidden, leaving the pieces and ground as they
 * were.
 */
export function hideBuiltCabin(snapshot: YardSnapshot): YardSnapshot {
  const copy = copySnapshot(snapshot);
  copy.cabin = false;
  return copy;
}

/** Copies a yard with the built cabin showing again. */
export function restoreBuiltCabin(snapshot: YardSnapshot): YardSnapshot {
  const copy = copySnapshot(snapshot);
  copy.cabin = true;
  return copy;
}

const SELECTION_GLOW = 0x3a2818;

/**
 * Adds a light warm glow to an emissive color while a piece is selected, and returns
 * the stored color when it is not, so the highlight clears on deselect.
 */
export function selectionEmissive(emissive: number, selected: boolean): number {
  const base = emissive & 0xffffff;
  if (!selected) {
    return base;
  }
  const mix = (channel: number, add: number) => Math.min(255, channel + add);
  const red = mix((base >> 16) & 255, (SELECTION_GLOW >> 16) & 255);
  const green = mix((base >> 8) & 255, (SELECTION_GLOW >> 8) & 255);
  const blue = mix(base & 255, SELECTION_GLOW & 255);
  return (red << 16) | (green << 8) | blue;
}

/**
 * A piece under the pointer wins. Otherwise a hit on the cabin is the cabin, and a
 * miss is empty ground.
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
 * True when a ray hits a move handle. The long axis lines and the drag plane are
 * only guides, so a click on those still counts as a click on the yard.
 */
export function hitsGizmoHandle(hits: readonly GizmoHit[]): boolean {
  return hits.some((hit) => hit.tag !== "helper" && hit.type !== "TransformControlsPlane");
}

/**
 * Decides a yard click. A picked tile places one piece on the next click, even when
 * that click lands on a build. With nothing picked, a piece or the cabin is selected,
 * and empty ground clears the selection instead of moving it.
 */
export function builderClickAction(
  tilePicked: boolean,
  pieceIndex: number,
  cabinBodyHit: boolean,
): "place" | "select-piece" | "select-cabin" | "clear" {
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
 * Picks a palette tile, or clears the pick when that same tile is clicked again, so
 * the second click does not place a piece.
 */
export function nextPickedTile<T extends string>(current: T | null, clicked: T): T | null {
  return current === clicked ? null : clicked;
}

/**
 * Adds an index to the selection, or removes it when it is already there, for a
 * shift-click.
 */
export function toggleSelection(selected: readonly number[], index: number): number[] {
  return selected.includes(index) ? selected.filter((item) => item !== index) : [...selected, index];
}

/**
 * The sideways step a duplicate and a paste share. Grid snap uses the place grid.
 * Without snap the step is half a meter, which is what a copy already used.
 */
export function duplicateStep(gridSnap: boolean): number {
  return gridSnap ? GRID_METERS : 0.5;
}

/**
 * Copies the selected pieces without moving them, so a later paste can place them.
 * Missing indexes are skipped, and the live pieces stay as they were.
 */
export function copiedPieces(pieces: readonly PlacedPiece[], indices: readonly number[]): PlacedPiece[] {
  return duplicatePieces(pieces, indices, 0);
}

/**
 * Places clipboard pieces one step aside so they do not cover the originals. The
 * clipboard itself is left unchanged.
 */
export function pastePieces(clipboard: readonly PlacedPiece[], step: number): PlacedPiece[] {
  return duplicatePieces(
    clipboard,
    clipboard.map((_, index) => index),
    step,
  );
}

/**
 * Copies the selected pieces one step along x, so the copies do not sit on the
 * originals. Missing indexes are skipped.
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
 * Copies a whole yard so a history entry stays put when the live yard changes. A
 * missing cabin counts as showing.
 */
function copySnapshot(snapshot: YardSnapshot): YardSnapshot {
  return {
    pieces: snapshot.pieces.map(copyPiece),
    terrain: cloneTerrain(snapshot.terrain),
    cabin: snapshot.cabin !== false,
  };
}

/** Appends a copy of the current yard and keeps only the newest thirty. */
export function remember(history: readonly YardSnapshot[], current: YardSnapshot): YardSnapshot[] {
  return [...history.map(copySnapshot), copySnapshot(current)].slice(-HISTORY_LIMIT);
}

/** Takes the newest yard off the history. An empty history has nothing to restore. */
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

/** An edit history with nothing to undo or redo. */
export function emptyStack(): EditStack {
  return { past: [], future: [] };
}

/**
 * Records the current yard for undo and drops redo, so a new edit starts a fresh
 * branch.
 */
export function pushEdit(stack: EditStack, current: YardSnapshot): EditStack {
  return { past: remember(stack.past, current), future: [] };
}

/**
 * Puts the current yard on the redo stack and returns the previous one. When nothing
 * is left to undo, the yard stays and redo is kept.
 */
export function undoEdit(
  stack: EditStack,
  current: YardSnapshot,
): { stack: EditStack; snapshot: YardSnapshot | null } {
  const restored = undo(stack.past);
  if (!restored.snapshot) {
    return { stack: { past: restored.history, future: stack.future.map(copySnapshot) }, snapshot: null };
  }
  return {
    stack: { past: restored.history, future: remember(stack.future, current) },
    snapshot: restored.snapshot,
  };
}

/**
 * Puts the current yard on the undo stack and returns the next redo entry. When
 * nothing is left to redo, the yard stays and undo is kept.
 */
export function redoEdit(
  stack: EditStack,
  current: YardSnapshot,
): { stack: EditStack; snapshot: YardSnapshot | null } {
  const restored = undo(stack.future);
  if (!restored.snapshot) {
    return { stack: { past: stack.past.map(copySnapshot), future: restored.history }, snapshot: null };
  }
  return {
    stack: { past: remember(stack.past, current), future: restored.history },
    snapshot: restored.snapshot,
  };
}
