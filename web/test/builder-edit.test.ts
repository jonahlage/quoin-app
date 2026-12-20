import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  blankYard,
  builderClickAction,
  builderClickTarget,
  copiedPieces,
  duplicateStep,
  emptyStack,
  hitsGizmoHandle,
  nextPickedTile,
  pastePieces,
  selectedLine,
  selectionEmissive,
  hideBuiltCabin,
  restoreBuiltCabin,
  movePiece,
  pieceFromTransform,
  pushEdit,
  redoEdit,
  remember,
  removeMatching,
  removePiece,
  seatPiece,
  turnPiece,
  undo,
  undoEdit,
} from "../src/builder-edit.ts";
import { matchesClear } from "../src/builder-pieces.ts";
import { GRID_METERS, placePiece, type PlacedPiece } from "../src/builder-place.ts";
import { applyBrush, blankTerrain, terrainEdited } from "../src/terrain.ts";

const log: PlacedPiece = {
  type: "log",
  position: [1, 0, -2],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

/**
 * A new piece and a move land on the half-meter grid.
 */
test("a new piece and a move sit on the half-meter grid", () => {
  assert.deepEqual(placePiece("barrel", { x: 1.2, z: -2.4 }).position, [1, 0, -2.5]);
  assert.deepEqual(movePiece(log, { x: 0.2, z: 0.8 }).position, [0, 0, 1]);
});

/**
 * With snap off, a place and a move keep the free point, and a piece can turn by 15 degrees.
 */
test("grid snap can stay off, and a piece can turn by 15 degrees", () => {
  assert.deepEqual(placePiece("barrel", { x: 1.2, z: -2.4 }, 0, false).position, [1.2, 0, -2.4]);
  assert.deepEqual(movePiece(log, { x: 0.2, z: 0.8 }, false).position, [0.2, log.position[1], 0.8]);
  const turned = turnPiece(log, Math.PI / 12);
  assert.ok(Math.abs(turned.rotation[1] - Math.PI / 12) < 0.001);
});

/**
 * A placed piece drops onto the shaped ground, keeping its ground point.
 */
test("a placed piece drops onto the shaped ground", () => {
  const raised = applyBrush(blankTerrain(), "raise", 0, 0, 2, 1);
  const seated = seatPiece(placePiece("log", { x: 0, z: 0 }), raised);
  assert.ok(seated.position[1] > 0.5);
  assert.equal(seated.position[0], 0);
  assert.equal(seated.position[2], 0);
});

/**
 * R turns a piece a quarter turn, four turns land back at zero, and Delete drops only that piece.
 */
test("R turns a piece a quarter turn and Delete drops only that piece", () => {
  const turned = turnPiece(log);
  assert.ok(Math.abs(turned.rotation[1] - Math.PI / 2) < 0.001);
  assert.deepEqual(turnPiece(turnPiece(turnPiece(turnPiece(log)))).rotation[1], 0);
  const yard = [log, { ...log, type: "rock" as const, position: [2, 0, 2] as [number, number, number] }];
  assert.deepEqual(removePiece(yard, 0).map((piece) => piece.type), ["rock"]);
  assert.equal(removePiece(yard, 5).length, 2);
});

/**
 * The move handles snap, drop, turn, and keep a piece a sensible size.
 */
test("the move handles snap, drop, turn, and keep a piece a sensible size", () => {
  const moved = pieceFromTransform(
    log,
    [1.2, 3, -0.2],
    [0, 0.1, 0],
    [1, 1, 1],
    { snap: true, rotationStep: 0, dropY: 0.4 },
  );
  assert.deepEqual(moved.position, [1, 0.4, 0]);
  // A small yaw with a quarter-turn step snaps back to zero.
  const rotated = pieceFromTransform(
    log,
    log.position,
    [0, 0.3, 0],
    [1, 1, 1],
    { snap: false, rotationStep: Math.PI / 2, dropY: null },
  );
  assert.equal(rotated.rotation[1], 0);
  const scaled = pieceFromTransform(
    log,
    log.position,
    log.rotation,
    [2, 0.05, 9],
    { snap: false, rotationStep: 0, dropY: null },
  );
  assert.deepEqual(scaled.scale, [2, 0.2, 8]);
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(page, /id="builder-move"/);
  assert.match(page, /id="builder-rotate"/);
  assert.match(page, /id="builder-scale"/);
  assert.match(scene, /TransformControls/);
  assert.match(scene, /pieceFromTransform/);
});

/**
 * A lifted piece keeps its height through the handles, undo, redo, copy, and paste. Paste and duplicate do not seat it.
 */
test("a lifted piece keeps its height through the handles, undo, and a paste", () => {
  const lifted: PlacedPiece = { ...log, position: [1, 2.5, -2] };
  const moved = pieceFromTransform(
    lifted,
    [1.2, 2.5, -0.2],
    [0, 0, 0],
    [1, 1, 1],
    { snap: true, rotationStep: 0, dropY: null },
  );
  assert.equal(moved.position[1], 2.5);
  assert.deepEqual([moved.position[0], moved.position[2]], [1, 0]);
  const sunk = pieceFromTransform(
    lifted,
    [1, -1.25, -2],
    lifted.rotation,
    lifted.scale,
    { snap: false, rotationStep: 0, dropY: null },
  );
  assert.equal(sunk.position[1], -1.25);
  const start = { pieces: [lifted], terrain: blankTerrain() };
  const raised = { pieces: [{ ...lifted, position: [1, 4, -2] as [number, number, number] }], terrain: blankTerrain() };
  const stack = pushEdit(emptyStack(), start);
  const back = undoEdit(stack, raised);
  assert.equal(back.snapshot?.pieces[0]?.position[1], 2.5);
  const forward = redoEdit(back.stack, back.snapshot ?? start);
  assert.equal(forward.snapshot?.pieces[0]?.position[1], 4);
  assert.equal(pastePieces([lifted], duplicateStep(true))[0]?.position[1], 2.5);
  assert.equal(copiedPieces([lifted], [0])[0]?.position[1], 2.5);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  // Handle commit, paste, and duplicate must not drop a lifted piece onto the ground.
  const commit = scene.slice(scene.indexOf("function commitGizmo"), scene.indexOf("function markDirty"));
  assert.equal(commit.includes("heightAt"), false);
  assert.match(commit, /dropY: null/);
  const paste = scene.slice(scene.indexOf("function pasteClipboard"), scene.indexOf("function duplicateSelected"));
  assert.doesNotMatch(paste, /seat\(/);
  const duplicate = scene.slice(scene.indexOf("function duplicateSelected"), scene.indexOf("function scatterOn"));
  assert.doesNotMatch(duplicate, /seat\(/);
});

/**
 * A position off the grid survives undo, redo, copy, and paste.
 */
test("a position off the grid survives undo, redo, and paste", () => {
  const odd: PlacedPiece = { ...log, position: [0.13, 1.37, -0.07] };
  const start = { pieces: [odd], terrain: blankTerrain() };
  const moved = { pieces: [{ ...odd, position: [0.4, 2.2, 0.08] as [number, number, number] }], terrain: blankTerrain() };
  const stack = pushEdit(emptyStack(), start);
  const back = undoEdit(stack, moved);
  assert.deepEqual(back.snapshot?.pieces[0]?.position, [0.13, 1.37, -0.07]);
  const forward = redoEdit(back.stack, back.snapshot ?? start);
  assert.deepEqual(forward.snapshot?.pieces[0]?.position, [0.4, 2.2, 0.08]);
  assert.deepEqual(pastePieces([odd], 0.5)[0]?.position, [0.63, 1.37, -0.07]);
  assert.deepEqual(copiedPieces([odd], [0])[0]?.position, [0.13, 1.37, -0.07]);
});

/**
 * Undo puts the yard back. With no history, undo does nothing.
 */
test("undo puts the yard back and does nothing when there is no history", () => {
  const history = remember([], { pieces: [log], terrain: blankTerrain() });
  const restored = undo(history);
  assert.deepEqual(restored.snapshot?.pieces, [log]);
  assert.deepEqual(undo([]), { history: [], snapshot: null });
});

/**
 * Redo puts back the edit that undo removed. A new edit clears redo.
 */
test("redo puts back the edit that undo removed, until a new edit", () => {
  const rock: PlacedPiece = { ...log, type: "rock", position: [2, 0, 2] };
  const start = { pieces: [log], terrain: blankTerrain() };
  const edited = { pieces: [log, rock], terrain: blankTerrain() };
  let stack = pushEdit(emptyStack(), start);
  const back = undoEdit(stack, edited);
  stack = back.stack;
  assert.deepEqual(back.snapshot?.pieces, [log]);
  const forward = redoEdit(stack, back.snapshot ?? start);
  assert.deepEqual(forward.snapshot?.pieces.map((piece) => piece.type), ["log", "rock"]);
  const again = undoEdit(forward.stack, forward.snapshot ?? edited);
  const fresh = pushEdit(again.stack, again.snapshot ?? start);
  // A new edit after undo drops the redo stack.
  assert.equal(redoEdit(fresh, edited).snapshot, null);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  assert.match(scene, /redoEdit/);
  assert.match(scene, /KeyY/);
  assert.match(scene, /shiftKey/);
  assert.match(page, /Ctrl\+Y/);
  assert.match(page, /Ctrl\+Shift\+Z/);
});

/**
 * A blank yard is flat, empty, and hides the cabin. Undo brings the old yard back, and redo blanks it again.
 */
test("a blank yard is flat and empty, hides the cabin, and undo brings the yard back", () => {
  const raised = applyBrush(blankTerrain(), "water", 1, -1, 2, 1);
  const tree: PlacedPiece = { ...log, type: "tree", position: [2, 0, 2] };
  const start = { pieces: [log, tree], terrain: raised, cabin: true };
  const stack = pushEdit(emptyStack(), start);
  const cleared = blankYard();
  assert.deepEqual(cleared.pieces, []);
  assert.equal(cleared.cabin, false);
  assert.equal(terrainEdited(cleared.terrain), false);
  assert.ok(cleared.terrain.paint.every((kind) => kind === "grass"));
  assert.equal(cleared.terrain.waterLevel, 0);
  assert.ok(cleared.terrain.heights.every((height) => height === 0));
  const back = undoEdit(stack, cleared);
  assert.equal(back.snapshot?.cabin, true);
  assert.deepEqual(back.snapshot?.pieces.map((piece) => piece.type), ["log", "tree"]);
  assert.equal(terrainEdited(back.snapshot?.terrain ?? cleared.terrain), true);
  const forward = redoEdit(back.stack, back.snapshot ?? start);
  assert.equal(forward.snapshot?.cabin, false);
  assert.deepEqual(forward.snapshot?.pieces, []);
});

/**
 * Clear by kind or pack drops only those pieces. Kept pieces are copies, not the original objects.
 */
test("clear by kind or pack drops only those pieces", () => {
  const yard = [
    placePiece("tree", { x: 0, z: 0 }),
    placePiece("town-wood-wall", { x: 1, z: 0 }),
    placePiece("town-tree", { x: 2, z: 0 }),
    placePiece("rock", { x: 3, z: 0 }),
  ];
  const plants = removeMatching(yard, (piece) => matchesClear(piece.type, "category:Plants"));
  assert.deepEqual(plants.map((piece) => piece.type), ["town-wood-wall", "rock"]);
  const town = removeMatching(yard, (piece) => matchesClear(piece.type, "pack:Town"));
  assert.deepEqual(town.map((piece) => piece.type), ["tree", "rock"]);
  const trees = removeMatching(yard, (piece) => matchesClear(piece.type, "trees"));
  assert.deepEqual(trees.map((piece) => piece.type), ["town-wood-wall", "rock"]);
  const walls = removeMatching(yard, (piece) => matchesClear(piece.type, "walls"));
  assert.deepEqual(walls.map((piece) => piece.type), ["tree", "town-tree", "rock"]);
  assert.equal(removeMatching(yard, (piece) => matchesClear(piece.type, "pack:Nope")).length, 4);
  assert.equal(matchesClear("nature-campfire", "trees"), false);
  assert.equal(matchesClear("nature-pine", "trees"), true);
  assert.equal(matchesClear("twelf-stone-wall", "walls"), true);
  const kept = removeMatching(yard, (piece) => matchesClear(piece.type, "category:Plants"));
  assert.notEqual(kept[0], yard[1]);
  assert.deepEqual(kept[0], yard[1]);
});

/**
 * The builder page tells you how to move, turn, delete, and undo, and the scene uses those edits.
 */
test("the builder page tells you how to move, turn, delete, and undo", () => {
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(page, /R turns/);
  assert.match(page, /Delete/);
  assert.match(page, /Ctrl\+Z/);
  assert.match(page, /<ul id="builder-help"/);
  const help = page.match(/<ul id="builder-help"[\s\S]*?<\/ul>/);
  assert.ok(help);
  assert.equal(help[0].match(/<li>/g)?.length, 6);
  assert.match(scene, /turnPiece/);
  assert.match(scene, /pieceFromTransform/);
  assert.match(scene, /undoYard/);
  assert.match(page, /id="builder-snap"/);
  assert.match(page, /id="builder-turn-15"/);
  assert.match(page, /id="builder-turn-90"/);
  assert.match(scene, /seatPiece/);
  assert.match(scene, /builder-snap/);
  assert.match(scene, /builder-turn-15/);
  assert.match(scene, /builderClickAction/);
  assert.doesNotMatch(scene, /function moveSelection/);
});

/**
 * Hiding the cabin keeps the pieces and the ground. Undo brings the cabin back. Restore shows the cabin again.
 */
test("hiding the cabin keeps the pieces and the ground, and undo brings the cabin back", () => {
  const raised = applyBrush(blankTerrain(), "water", 1, -1, 2, 1);
  const start = { pieces: [log], terrain: raised, cabin: true };
  const stack = pushEdit(emptyStack(), start);
  const hidden = hideBuiltCabin(start);
  assert.equal(hidden.cabin, false);
  // Hide copies the pieces and the ground so a later edit cannot change the saved snapshot.
  assert.notEqual(hidden.pieces[0], log);
  assert.deepEqual(hidden.pieces, [log]);
  assert.notEqual(hidden.terrain, raised);
  assert.equal(terrainEdited(hidden.terrain), true);
  assert.equal(start.cabin, true);
  const back = undoEdit(stack, hidden);
  assert.equal(back.snapshot?.cabin, true);
  assert.deepEqual(back.snapshot?.pieces, [log]);
  const again = redoEdit(back.stack, back.snapshot ?? start);
  assert.equal(again.snapshot?.cabin, false);
  const restored = restoreBuiltCabin(hidden);
  assert.equal(restored.cabin, true);
  assert.deepEqual(restored.pieces, [log]);
  assert.equal(terrainEdited(restored.terrain), true);
  assert.notEqual(restored.pieces[0], hidden.pieces[0]);
});

/**
 * A click on the cabin selects the whole cabin. A placed piece under the pointer wins, and empty ground is ground.
 */
test("a click on the cabin selects the whole cabin, and a placed piece wins", () => {
  assert.equal(builderClickTarget(-1, true), "cabin");
  assert.equal(builderClickTarget(2, true), "piece");
  assert.equal(builderClickTarget(-1, false), "ground");
});

/**
 * The gizmo axis lines and the drag plane do not swallow a yard click. A mesh handle still counts as the gizmo.
 */
test("the gizmo axis lines do not swallow a yard click", () => {
  assert.equal(hitsGizmoHandle([]), false);
  assert.equal(hitsGizmoHandle([{ tag: "helper", type: "Line" }]), false);
  assert.equal(hitsGizmoHandle([{ type: "TransformControlsPlane" }]), false);
  assert.equal(
    hitsGizmoHandle([{ tag: "helper", type: "Line" }, { type: "TransformControlsPlane" }]),
    false,
  );
  assert.equal(hitsGizmoHandle([{ tag: "helper", type: "Line" }, { type: "Mesh" }]), true);
  assert.equal(hitsGizmoHandle([{ type: "Mesh" }]), true);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const gizmo = scene.slice(scene.indexOf("function pointerHitsGizmo"), scene.indexOf("canvas.addEventListener(\"pointermove\""));
  assert.match(gizmo, /hitsGizmoHandle/);
});

/**
 * A picked tile places on the next click, even on a piece or the cabin. With no pick, a click selects or clears.
 */
test("a picked tile places on the next click, and empty ground clears the selection", () => {
  assert.equal(builderClickAction(true, 4, true), "place");
  assert.equal(builderClickAction(true, -1, true), "place");
  assert.equal(builderClickAction(true, -1, false), "place");
  assert.equal(builderClickAction(false, 0, true), "select-piece");
  assert.equal(builderClickAction(false, -1, true), "select-cabin");
  assert.equal(builderClickAction(false, -1, false), "clear");
});

/**
 * Selecting a piece says which, including a count when several are selected, and clearing the selection.
 */
test("selecting a piece says which", () => {
  assert.equal(selectedLine(1, "Barrel"), "Barrel selected.");
  assert.equal(selectedLine(1, null), "1 piece selected.");
  assert.equal(selectedLine(3, null), "3 pieces selected.");
  assert.equal(selectedLine(0, null), "Selection cleared.");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const select = scene.slice(scene.indexOf('action === "select-piece"'), scene.indexOf('action === "select-cabin"'));
  assert.match(select, /selectedLine\(/);
});

/**
 * Clicking a tile picks it. Clicking a different tile switches the pick. Clicking the picked tile again clears it.
 */
test("clicking the picked tile again clears the pick", () => {
  assert.equal(nextPickedTile(null, "log"), "log");
  assert.equal(nextPickedTile("log", "rock"), "rock");
  assert.equal(nextPickedTile("log", "log"), null);
});

/**
 * A selected piece gains a warm glow that clears when it is not selected. A pale piece stays pale.
 */
test("a selected piece gains a warm glow that clears when it is not selected", () => {
  assert.equal(selectionEmissive(0x112233, false), 0x112233);
  assert.equal(selectionEmissive(0, true), 0x3a2818);
  assert.equal(selectionEmissive(0x9a6a3a, true), 0xd49252);
  assert.equal(selectionEmissive(0xf0e0d0, true), 0xffffe8);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(scene, /selectionEmissive/);
  assert.match(scene, /is-pressed/);
  assert.match(css, /#builder-pieces button\.is-armed\s*\{[^}]*box-shadow/);
  assert.match(css, /#builder-pieces button\.is-pressed\s*\{[^}]*translateY/);
});

/**
 * Copy keeps the selection and copies the pieces. Paste steps aside by the duplicate offset and leaves the copies in place.
 */
test("copy keeps the selection and paste steps aside by the duplicate offset", () => {
  const rock: PlacedPiece = { ...log, type: "rock", position: [2, 0, 2] };
  const copied = copiedPieces([log, rock], [0, 5, 1]);
  assert.deepEqual(
    copied.map((piece) => piece.type),
    ["log", "rock"],
  );
  assert.deepEqual(copied[0]?.position, log.position);
  assert.notEqual(copied[0], log);
  assert.deepEqual(log.position, [1, 0, -2]);
  assert.equal(duplicateStep(true), GRID_METERS);
  assert.equal(duplicateStep(false), 0.5);
  const pasted = pastePieces(copied, duplicateStep(false));
  assert.equal(pasted[0]?.position[0], 1.5);
  assert.equal(pasted[1]?.position[0], 2.5);
  assert.equal(pasted[0]?.position[1], log.position[1]);
  assert.deepEqual(copied[0]?.position, log.position);
  assert.deepEqual(pastePieces([], duplicateStep(true)), []);
});

/**
 * Ctrl+C copies and Ctrl+V pastes one undo step. Typing in a field is left alone.
 */
test("Ctrl+C copies and Ctrl+V pastes one undo step, and typing is left alone", () => {
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const keys = scene.slice(scene.indexOf('addEventListener("keydown"'), scene.indexOf('addEventListener("keyup"'));
  // The input guard must run before copy and paste, so typing is not treated as a yard edit.
  const guard = keys.indexOf("HTMLInputElement");
  const copy = keys.indexOf('event.code === "KeyC"');
  const paste = keys.indexOf('event.code === "KeyV"');
  assert.ok(guard >= 0 && copy > guard && paste > copy);
  assert.match(keys, /copySelected/);
  assert.match(keys, /pasteClipboard/);
  const copyFn = scene.slice(scene.indexOf("function copySelected"), scene.indexOf("function pasteClipboard"));
  const duplicate = scene.slice(scene.indexOf("function duplicateSelected"), scene.indexOf("function scatterOn"));
  const pasted = scene.slice(scene.indexOf("function pasteClipboard"), scene.indexOf("function duplicateSelected"));
  assert.match(copyFn, /copiedPieces/);
  assert.match(duplicate, /duplicateStep/);
  assert.match(pasted, /pastePieces/);
  assert.match(pasted, /duplicateStep/);
  assert.match(pasted, /rememberNow\(\)/);
  assert.match(page, /Ctrl\+C copies/);
  assert.match(page, /Ctrl\+V pastes/);
});

/**
 * The yard click places one picked piece, or selects. Empty ground does not move a piece.
 */
test("the yard click places one picked piece, or selects, and empty ground does not move", () => {
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  assert.match(scene, /builderClickAction/);
  assert.match(scene, /nextPickedTile/);
  assert.doesNotMatch(scene, /function moveSelection/);
  assert.match(page, /The next click places one/);
  assert.match(page, /Empty ground clears the selection/);
  assert.doesNotMatch(page, /then the ground, to move it/);
});

/**
 * Remove cabin and restore cabin sit at the top of the pieces panel and do not write the yard file.
 */
test("remove cabin and restore cabin sit at the top and do not write the yard file", () => {
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const script = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const outside = readFileSync(new URL("../src/outside.ts", import.meta.url), "utf8");
  const top = page.slice(page.indexOf('aria-label="Pieces"'), page.indexOf('id="builder-ground"'));
  assert.match(top, /id="builder-remove-cabin"/);
  assert.match(top, /Remove cabin/);
  assert.match(top, /id="builder-restore-cabin"/);
  assert.match(top, /Restore cabin/);
  assert.match(outside, /name = "cabin-body"/);
  assert.match(scene, /builderClickAction/);
  assert.match(scene, /hideBuiltCabin/);
  assert.match(scene, /restoreBuiltCabin/);
  assert.match(scene, /getObjectByName\("cabin-body"\)/);
  assert.match(scene, /builder-cabin-selected/);
  const undoFn = scene.slice(scene.indexOf("function undoYardEdit"), scene.indexOf("function redoYardEdit"));
  assert.match(undoFn, /cabin: cabinShown/);
  const redoFn = scene.slice(scene.indexOf("function redoYardEdit"), scene.indexOf("function pieceUnderPointer"));
  assert.match(redoFn, /cabin: cabinShown/);
  const remove = script.slice(script.indexOf('"#builder-remove-cabin"'), script.indexOf('"#builder-restore-cabin"'));
  assert.match(remove, /removeCabin\(\)/);
  assert.doesNotMatch(remove, /writeLayout/);
  assert.doesNotMatch(remove, /fetch\(/);
  const restore = script.slice(script.indexOf('"#builder-restore-cabin"'), script.indexOf("function clearToBlank"));
  assert.match(restore, /restoreCabin\(\)/);
  assert.doesNotMatch(restore, /writeLayout/);
  assert.doesNotMatch(restore, /fetch\(/);
});
