import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from "three";
import { settleModel } from "../src/builder-fit.ts";
import { PIECES, acceptPieces, canAddPiece, filterTray, isPieceId, makePiece, pieceModel, piecePack, pushRecent, trayGroups } from "../src/builder-pieces.ts";
import { blankYard, emptyStack, movePiece, pieceFromTransform, pushEdit, turnPiece, undoEdit } from "../src/builder-edit.ts";
import { placePiece } from "../src/builder-place.ts";

const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");

test("the tray lists the cabin pieces in plain language", () => {
  assert.deepEqual(PIECES.map((piece) => piece.id), [
    "log",
    "post",
    "rail",
    "lantern",
    "rock",
    "tree",
    "barrel",
    "firewood",
    "bush",
    "step",
    "path-stone",
    "chest",
    "table",
    "town-fence",
    "town-gate",
    "town-planks",
    "town-wood-pillar",
    "town-beam",
    "town-wood-stairs",
    "town-wood-wall",
    "town-door",
    "town-shutters",
    "town-roof",
    "town-gable",
    "town-cart",
    "town-lantern",
    "town-rock",
    "town-pebble",
    "town-boulder",
    "town-chimney",
    "town-stone-pillar",
    "town-tree",
    "town-tall-tree",
    "town-hedge",
    "town-mill",
    "nature-pine",
    "nature-tall-pine",
    "nature-small-pine",
    "nature-bush",
    "nature-grass",
    "nature-moss",
    "nature-mushroom",
    "nature-stump",
    "nature-log",
    "nature-log-stack",
    "nature-campfire",
    "nature-rock",
    "nature-pebble",
    "nature-cliff",
    "nature-path",
    "nature-canoe",
    "nature-paddle",
    "nature-lily",
    "nature-bridge",
    "survival-barrel",
    "survival-crate",
    "survival-chest",
    "survival-fence",
    "survival-wood",
    "survival-sign",
    "survival-shed",
    "survival-log",
    "survival-bench",
    "survival-bedroll",
    "survival-bottle",
    "survival-bucket",
    "survival-axe",
    "survival-pit",
    "survival-stones",
    "survival-rock",
    "survival-fish",
    "survival-tree",
    "twelf-dock",
    "twelf-dock-corner",
    "twelf-dock-end",
    "twelf-dock-ladder",
    "twelf-canoe",
    "twelf-rowboat",
    "twelf-paddle",
    "twelf-bridge",
    "twelf-mooring",
    "twelf-creek-stones",
    "twelf-pine",
    "twelf-small-pine",
    "twelf-fir",
    "twelf-birch",
    "twelf-reeds",
    "twelf-lily",
    "twelf-bush",
    "twelf-mushrooms",
    "twelf-fallen-log",
    "twelf-stump",
    "twelf-woodshed",
    "twelf-wall",
    "twelf-door",
    "twelf-roof",
    "twelf-rail",
    "twelf-step",
    "twelf-fence",
    "twelf-gate",
    "twelf-wood-pile",
    "twelf-seat",
    "twelf-lantern",
    "twelf-boulder",
    "twelf-cliff",
    "twelf-standing",
    "twelf-flat",
    "twelf-stone-wall",
    "twelf-chimney",
    "twelf-fire",
    "twelf-block",
    "saltwind-dock",
    "saltwind-dock-end",
    "saltwind-platform",
    "saltwind-stairs",
    "saltwind-rail",
    "saltwind-bollard",
    "saltwind-pilings",
    "saltwind-quay",
    "saltwind-quay-corner",
    "saltwind-quay-stairs",
    "saltwind-cottage",
    "saltwind-boathouse",
    "saltwind-shed",
    "saltwind-wall",
    "saltwind-door",
    "saltwind-window",
    "saltwind-post",
    "saltwind-roof",
    "saltwind-floor",
    "saltwind-rowboat",
    "saltwind-fishing",
    "saltwind-sailboat",
    "saltwind-oars",
    "saltwind-pine",
    "saltwind-small-pine",
    "saltwind-birch",
    "saltwind-reeds",
    "saltwind-rock",
    "saltwind-driftwood",
    "saltwind-barrel",
    "saltwind-fire",
    "saltwind-rack",
    "saltwind-net",
    "saltwind-anchor",
    "saltwind-lamp",
    "elleta-log-wall",
    "elleta-wall",
    "elleta-door-wall",
    "elleta-door",
    "elleta-window",
    "elleta-roof",
    "elleta-stairs",
    "elleta-rail",
    "elleta-fence",
    "elleta-bridge",
    "elleta-lean-to",
    "elleta-tower",
    "elleta-fire",
    "elleta-lantern",
    "elleta-wood",
    "elleta-bench",
    "elleta-torch",
    "elleta-barrel",
    "elleta-fish-rack",
    "elleta-pine",
    "elleta-small-pine",
    "elleta-birch",
    "elleta-fallen-log",
    "elleta-stump",
    "elleta-boulder",
    "elleta-cliff",
    "elleta-reeds",
    "elleta-bush",
    "elleta-mushrooms",
    "village-house",
    "village-cottage",
    "village-wall",
    "village-door-wall",
    "village-window",
    "village-roof",
    "village-door",
    "village-stairs",
    "village-tower",
    "village-fence",
    "village-tall-fence",
    "village-barrel",
    "village-bench",
    "village-logs",
    "village-chest",
    "village-cart",
    "village-log",
    "village-stump",
    "village-lantern",
    "village-chimney",
    "village-well",
    "village-rock",
    "village-path",
    "village-tree",
    "village-narrow-tree",
    "village-reeds",
    "village-mushroom",
    "village-boat",
    "village-paddle",
    "village-fire",
  ]);
  for (const piece of PIECES) {
    assert.match(piece.label, /^[A-Z][A-Za-z ]+$/);
    assert.equal(piece.label.includes("-"), false);
    assert.equal(isPieceId(piece.id), true);
  }
  assert.equal(isPieceId("dragon"), false);
  assert.equal(isPieceId(""), false);
});

test("each piece sits on the ground", () => {
  for (const piece of PIECES) {
    const box = new Box3().setFromObject(makePiece(piece.id));
    assert.ok(Number.isFinite(box.min.y), piece.id);
    assert.ok(box.min.y >= -0.02 && box.min.y <= 0.05, piece.id + " bottom " + box.min.y);
    assert.ok(box.max.y > box.min.y + 0.05, piece.id);
  }
});

test("the lantern piece uses the cabin lantern", () => {
  const marker = new Group();
  marker.name = "wall-lantern";
  const piece = makePiece("lantern", { lantern: () => marker });
  assert.equal(piece.children.includes(marker), true);
});

test("the builder page has a parts tray and does not hard-code the piece names", () => {
  assert.match(page, /id="builder-pieces"/);
  assert.doesNotMatch(page, />Log</);
  assert.match(script, /PIECES/);
  assert.match(script, /builder-pieces/);
  assert.match(script, /trayGroups/);
});

test("a search and a category narrow the tray by plain names", () => {
  assert.deepEqual(
    filterTray(PIECES, "pine", "All").map((piece) => piece.label),
    ["Pine", "Tall pine", "Small pine", "Forest pine", "Young pine", "Harbor pine", "Short harbor pine", "Camp pine", "Young camp pine"],
  );
  assert.deepEqual(
    filterTray(PIECES, "log", "Wood").map((piece) => piece.label),
    ["Log", "Fallen log", "Log stack", "Cut log", "Forest log", "Log wall", "Log seat", "Camp log wall", "Log bench", "Camp log", "Village logs", "Village log"],
  );
  assert.equal(filterTray(PIECES, "dragon", "All").length, 0);
  assert.equal(filterTray(PIECES, "", "All").length, PIECES.length);
  assert.ok(filterTray(PIECES, "", "Stone").every((piece) => piece.category === "Stone"));
  assert.match(page, /id="builder-find"/);
  assert.match(page, /Find a piece/);
  assert.match(script, /filterTray/);
  assert.match(script, /builder-filters/);
});

test("the pieces tray is large enough to see, and it can hide or grow", () => {
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(page, /id="builder-tray-toggle"/);
  assert.match(page, /id="builder-tray-resize"/);
  assert.match(css, /--tray-width,\s*640px/);
  assert.match(css, /\.builder-thumb\s*\{[^}]*width:\s*160px/);
  assert.match(css, /\.builder-tray\s*\{[^}]*overflow:\s*auto/);
  assert.match(page, /id="builder-packs"/);
  const thumbs = readFileSync(new URL("../src/builder-thumbs.ts", import.meta.url), "utf8");
  assert.match(thumbs, /const SIZE = 160/);
  assert.match(script, /is-tray-hidden/);
  assert.match(script, /--tray-width/);
});

test("pack tabs and recent pieces narrow the tray", () => {
  assert.equal(piecePack("log"), "Cabin");
  assert.equal(piecePack("nature-pine"), "Nature");
  assert.equal(piecePack("town-fence"), "Town");
  assert.equal(piecePack("survival-crate"), "Survival");
  assert.equal(piecePack("twelf-pine"), "Campsite");
  assert.equal(piecePack("saltwind-dock"), "Harbor");
  assert.equal(piecePack("elleta-bench"), "Trail");
  assert.equal(piecePack("village-well"), "Village");
  assert.ok(filterTray(PIECES, "", "All", "Nature").every((piece) => piece.id.startsWith("nature-")));
  assert.equal(filterTray(PIECES, "pine", "Plants", "Nature").length > 0, true);
  assert.deepEqual(pushRecent(["tree", "log"], "log"), ["log", "tree"]);
  assert.equal(pushRecent(["a", "b", "c", "d", "e", "f", "g", "h"], "z").length, 8);
  assert.match(page, /id="builder-packs"/);
  assert.match(page, /id="builder-recent"/);
  assert.match(script, /piecePack/);
  assert.match(script, /pushRecent/);
  assert.match(script, /Recent/);
});

test("the tray groups pieces by category", () => {
  assert.deepEqual(
    trayGroups(PIECES).map((group) => group.category),
    ["Wood", "Light", "Stone", "Plants", "Shore", "Camp"],
  );
  for (const group of trayGroups(PIECES)) {
    assert.ok(group.pieces.length > 0, group.category);
    assert.ok(group.pieces.every((piece) => piece.category === group.category));
  }
});

test("town models sit on the ground and use a darker flat color", () => {
  const root = new Group();
  const mesh = new Mesh(
    new BoxGeometry(1, 1, 1),
    new MeshStandardMaterial({ color: 0xffffff }),
  );
  mesh.position.y = 2;
  root.add(mesh);
  settleModel(root);
  const box = new Box3().setFromObject(root);
  assert.ok(box.min.y >= -0.02 && box.min.y <= 0.05);
  const material = mesh.material as MeshStandardMaterial;
  assert.ok(material.color.r < 0.7);
  assert.equal(material.flatShading, true);
  const bright = new Group();
  const basic = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0x22ddbb }));
  basic.position.y = 0.5;
  bright.add(basic);
  settleModel(bright, 4);
  const fitted = new Box3().setFromObject(bright);
  assert.ok(Math.abs(fitted.max.y - fitted.min.y - 4) < 0.05);
  assert.ok(fitted.min.y >= -0.02 && fitted.min.y <= 0.05);
  const lit = basic.material as MeshStandardMaterial;
  assert.equal(lit.type, "MeshLambertMaterial");
  assert.ok(lit.color.g < 0.7);
});

test("fantasy town pieces are packed glb files with a credit", () => {
  const credits = readFileSync(new URL("../../THIRD_PARTY_ASSETS/credits.md", import.meta.url), "utf8");
  assert.match(credits, /https:\/\/kenney\.nl\/assets\/fantasy-town-kit/);
  assert.match(credits, /https:\/\/kenney\.nl\/assets\/nature-kit/);
  assert.match(credits, /https:\/\/kenney\.nl\/assets\/survival-kit/);
  assert.match(credits, /https:\/\/studio\.twelftech\.com/);
  assert.match(credits, /https:\/\/keremalbayrk\.itch\.io\/saltwind-harbor-low-poly-fishing-village/);
  assert.match(credits, /https:\/\/elleta\.itch\.io\/stylized-low-poly-survival-camp-3d-asset-pack/);
  assert.match(credits, /https:\/\/justcreate3d\.itch\.io\/low-poly-medieval-village/);
  assert.match(credits, /CC0/);
  const dir = new URL("../art/builder/fantasy-town/", import.meta.url);
  const names = readdirSync(dir);
  assert.ok(names.every((name) => name.endsWith(".glb")));
  assert.equal(names.some((name) => name.includes("banner")), false);
  for (const piece of PIECES) {
    const model = pieceModel(piece.id);
    if (!model) {
      continue;
    }
    const file = new URL("../art/builder/" + model.file, import.meta.url);
    assert.equal(existsSync(file), true, model.file);
    const buf = readFileSync(file);
    const jsonLength = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLength).toString("utf8")) as {
      images?: { uri?: string }[];
      buffers?: { uri?: string }[];
    };
    for (const image of json.images ?? []) {
      assert.equal(image.uri, undefined, model.file);
    }
    for (const buffer of json.buffers ?? []) {
      assert.equal(buffer.uri, undefined, model.file);
    }
  }
});

test("the table is placed once and still uses the cabin writing desk", () => {
  assert.equal(canAddPiece("table", []), true);
  assert.equal(canAddPiece("table", [{ type: "table" }]), false);
  assert.equal(canAddPiece("log", [{ type: "log" }, { type: "log" }]), true);
  const first = placePiece("table", { x: 1.2, z: -0.4 }, 0, true);
  const second = placePiece("table", { x: 4, z: 1 }, 0, true);
  const log = placePiece("log", { x: 0, z: 0 }, 0, true);
  assert.deepEqual(acceptPieces([first], [second, log]).map((piece) => piece.type), ["log"]);
  assert.equal(acceptPieces([], [first, second]).length, 1);
  const mesh = makePiece("table");
  assert.equal(mesh.userData.kind, undefined);
  const moved = movePiece(first, { x: 2.1, z: 0.6 }, true);
  const turned = turnPiece(moved);
  const lifted = pieceFromTransform(
    turned,
    [moved.position[0], 1.5, moved.position[2]],
    turned.rotation,
    turned.scale,
    { snap: true, rotationStep: Math.PI / 2, dropY: null },
  );
  assert.equal(lifted.type, "table");
  assert.equal(lifted.position[1], 1.5);
  assert.notEqual(lifted.rotation[1], first.rotation[1]);
  const before = blankYard();
  const stack = pushEdit(emptyStack(), before);
  const undone = undoEdit(stack, { ...before, pieces: [lifted] });
  assert.deepEqual(undone.snapshot?.pieces, []);
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  assert.match(hall, /makeRoundTable\(\)/);
  assert.match(hall, /table\.userData\.kind = "table"/);
  assert.match(hall, /async function goTable/);
  assert.match(hall, /const SCROLL_AT = \{ x: SCROLL_XZ\.x, y: TABLE_TOP \+ 0\.03/);
  assert.match(hall, /findPlacedTable/);
  assert.match(hall, /writing-desk/);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(scene, /canAddPiece/);
  assert.match(scene, /acceptPieces/);
});
