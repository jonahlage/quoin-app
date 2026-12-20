/**
 * The short lines the builder shows for a pick, a place, a turn, a delete, a copy,
 * a paste, a duplicate, a scatter, a look, a ground stroke, a handle set, a keys sheet,
 * a blank yard, a kept yard, an undo, and a redo. The
 * yard itself does not say what just happened, so these lines do.
 */

/**
 * The line for a palette pick.
 *
 * `label` is the piece name, or null when the pick was cleared. Returns the
 * cleared line, or the picked line that says to click the ground. Does not
 * change the pick.
 */
export function pickLine(label: string | null): string {
  if (!label) {
    return "Pick cleared.";
  }
  return `${label} is picked. Click the ground to place it.`;
}

/**
 * The line after a piece lands in the yard.
 *
 * `label` is the piece name. Returns the placed line. Does not place a piece.
 */
export function placedLine(label: string): string {
  return `Placed ${label}.`;
}

/**
 * The line after a turn.
 *
 * `count` is how many pieces turned and `degrees` is the step that was used.
 * Returns a line for nothing selected, one piece, or several. Does not turn a
 * piece.
 */
export function turnedLine(count: number, degrees: number): string {
  if (count <= 0) {
    return "Nothing to turn.";
  }
  if (count === 1) {
    return `Turned the piece by ${degrees}°.`;
  }
  return `Turned ${count} pieces by ${degrees}°.`;
}

/**
 * The line after undo or redo.
 *
 * `which` is undo or redo and `restored` is whether a yard came back. Returns
 * the restore line, or the empty-history line. Does not change the yard.
 */
export function historyLine(which: "undo" | "redo", restored: boolean): string {
  if (which === "undo") {
    return restored ? "Undid the last change." : "Nothing to undo.";
  }
  return restored ? "Redid the change." : "Nothing to redo.";
}

/**
 * The line after a copy.
 *
 * `count` is how many pieces were copied. Returns a line for nothing
 * selected, one piece, or several. Does not copy a piece.
 */
export function copiedLine(count: number): string {
  if (count <= 0) {
    return "Nothing to copy.";
  }
  if (count === 1) {
    return "Copied the piece.";
  }
  return `Copied ${count} pieces.`;
}

/**
 * The line after a paste.
 *
 * `count` is how many pieces were pasted. Returns a line for an empty
 * clipboard, one piece, or several. Does not paste a piece.
 */
export function pastedLine(count: number): string {
  if (count <= 0) {
    return "Nothing to paste.";
  }
  if (count === 1) {
    return "Pasted the piece.";
  }
  return `Pasted ${count} pieces.`;
}

/**
 * The line after a duplicate.
 *
 * `count` is how many pieces were duplicated. Returns a line for nothing
 * selected, one piece, or several. Does not duplicate a piece.
 */
export function duplicatedLine(count: number): string {
  if (count <= 0) {
    return "Nothing to duplicate.";
  }
  if (count === 1) {
    return "Duplicated the piece.";
  }
  return `Duplicated ${count} pieces.`;
}

/**
 * The line after a scatter stroke.
 *
 * `count` is how many pieces were planted. Returns a line for nothing
 * planted, one piece, or several. Does not scatter a piece.
 */
export function scatteredLine(count: number): string {
  if (count <= 0) {
    return "Nothing scattered.";
  }
  if (count === 1) {
    return "Scattered the piece.";
  }
  return `Scattered ${count} pieces.`;
}

/**
 * The line after a delete.
 *
 * `count` is how many pieces were removed. Returns a line for nothing
 * selected, one piece, or several. Does not remove a piece.
 */
export function removedLine(count: number): string {
  if (count <= 0) {
    return "Nothing to remove.";
  }
  if (count === 1) {
    return "Removed the piece.";
  }
  return `Removed ${count} pieces.`;
}

/** Where Look aims. A selected piece wins, then the cabin. */
export type LookAt = "piece" | "cabin" | "none";

/**
 * Choose what Look should aim at.
 *
 * `hasPiece` is whether a piece is selected and `cabinSelected` is whether
 * the cabin is selected. Returns `piece` when a piece is picked, otherwise
 * `cabin` when the cabin counts, otherwise `none`. Does not move the camera.
 */
export function lookAt(hasPiece: boolean, cabinSelected: boolean): LookAt {
  if (hasPiece) {
    return "piece";
  }
  if (cabinSelected) {
    return "cabin";
  }
  return "none";
}

/**
 * The line when Look aims at the cabin, or when nothing is selected.
 *
 * `which` is `cabin` or `none`. Returns the matching line. A piece just moves
 * the camera, so that aim stays quiet and is not passed here. Does not move
 * the camera.
 */
export function lookedLine(which: "cabin" | "none"): string {
  if (which === "cabin") {
    return "Looking at the cabin.";
  }
  return "Nothing to look at.";
}

/**
 * The line after a ground stroke.
 *
 * `label` is the armed tool name and `count` is how many ground points
 * changed. Returns the miss line when the stroke changed nothing, otherwise
 * the line that names the tool. Does not change the ground.
 */
export function brushedLine(label: string, count: number): string {
  if (count <= 0) {
    return "The ground stayed as it was.";
  }
  return `${label} changed the ground.`;
}

/**
 * The line after the move, rotate, or scale handles are chosen.
 *
 * `mode` is the handle set. Returns the line that names it, including from
 * the number keys. Does not change the handles.
 */
export function handleLine(mode: "translate" | "rotate" | "scale"): string {
  if (mode === "rotate") {
    return "Rotate handles.";
  }
  if (mode === "scale") {
    return "Scale handles.";
  }
  return "Move handles.";
}

/**
 * The line after the turn step changes.
 *
 * `fine` is true for the fifteen-degree step. Returns the fine line or the
 * quarter-turn line, so the last note does not stay in place. Does not change
 * the step.
 */
export function turnStepLine(fine: boolean): string {
  return fine ? "Turn step is 15°." : "Turn step is 90°.";
}

/**
 * The line after a ground tool is armed or put away.
 *
 * `label` is the tool name, or null when the tool is off. Returns the off
 * line or the ready line, so the last note does not stay. Does not arm a
 * tool.
 */
export function groundToolLine(label: string | null): string {
  if (!label) {
    return "The ground tool is off.";
  }
  return `${label} is ready.`;
}

/**
 * The line after the keys sheet is hidden or shown.
 *
 * `open` is true when the sheet just opened. Returns the shown or hidden
 * line, so the last note does not stay. Does not change the sheet.
 */
export function keysLine(open: boolean): string {
  return open ? "Keys shown." : "Keys hidden.";
}

/**
 * The line when New blank yard opens the question.
 *
 * Takes no parameters. Returns the ask line. The yard stays until a choice is
 * made, and this says so instead of leaving the last note. Does not clear the
 * yard.
 */
export function blankAskLine(): string {
  return "Choose a blank yard.";
}

/**
 * The line when the blank-yard question closes without clearing.
 *
 * Takes no parameters. Returns the kept line. Escape and Keep this yard both
 * leave the yard, and this says so. Does not change the yard.
 */
export function keptYardLine(): string {
  return "Kept this yard.";
}
