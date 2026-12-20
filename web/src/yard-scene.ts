import { Box3, Group, Scene, type Object3D } from "three";
import { attachWarmGlow, tickWarmGlow } from "./piece-glow.ts";
import { makePiece, pieceModel, type PieceHooks } from "./builder-pieces.ts";
import type { PlacedPiece } from "./builder-place.ts";
import { findPlacedDoor, hingePlacement, isSwingingDoor } from "./door-entry.ts";
import { FRONT_DOOR_X, patioWalk, placedPoint, ROOM, WINDOW_Z } from "./hall-frame.ts";
import { makeTerrainMesh, tickWater } from "./terrain-mesh.ts";
import { blankTerrain, terrainEdited, type Terrain } from "./terrain.ts";
import { placeAutoLanterns } from "./auto-lanterns.ts";
import { decodeLayout } from "./yard-layout.ts";

// Same moon as outside.ts MOON_AT. This file cannot import that module in the node tests.
const MOON_AT = { x: 2.4, y: 13.2, z: -6 };

/**
 * Wraps a loaded door so its right edge is the hinge and the mesh stays put.
 *
 * `model` is the loaded door mesh. Returns a group whose origin sits on the
 * hinge. The cabin yaws this group to open the leaf. The camp door is the
 * placed entrance. Shifts the mesh inside the group so the world position
 * does not jump when the hinge moves.
 */
function hingeModel(model: Object3D): Group {
  model.updateMatrixWorld(true);
  const box = new Box3().setFromObject(model);
  // The right edge of the box is the hinge, matching the built-in leaf.
  const place = hingePlacement(box.max.x);
  const hinge = new Group();
  hinge.position.x = place.hinge;
  // Counter the hinge shift so the leaf still occupies the same world box.
  model.position.x += place.mesh;
  hinge.add(model);
  return hinge;
}

/**
 * Places each saved piece, then swaps in its loaded model when one exists.
 *
 * `scene` is the hall scene. `pieces` are the decoded placements. `hooks`
 * defaults to none, and a lantern hook supplies the hall lamp when a post
 * needs one. Returns the group added to the scene. Adds that group, stores
 * it for the glow tick, and starts model loads that fill in after the first
 * frame. A load that finishes after the piece has left the group is dropped.
 */
export function addSavedPieces(
  scene: Scene,
  pieces: readonly PlacedPiece[],
  hooks: PieceHooks = {},
): Group {
  const root = new Group();
  root.name = "saved-yard";
  const door = findPlacedDoor(pieces);
  for (const piece of pieces) {
    const mesh = makePiece(piece.type, hooks);
    mesh.position.set(piece.position[0], piece.position[1], piece.position[2]);
    mesh.rotation.set(piece.rotation[0], piece.rotation[1], piece.rotation[2]);
    mesh.scale.set(piece.scale[0], piece.scale[1], piece.scale[2]);
    if (piece.type === "table") {
      // The writing desk stands in for this mesh, so the hall can find it.
      mesh.userData.shellTable = true;
    }
    const swinging = piece === door && isSwingingDoor(piece.type);
    if (swinging) {
      mesh.userData.kind = "door";
      mesh.userData.swing = true;
      // The cabin yaws from this saved heading when the leaf opens.
      mesh.userData.baseYaw = piece.rotation[1];
    }
    root.add(mesh);
    const model = pieceModel(piece.type);
    if (!model || typeof document === "undefined") {
      // Unit tests have no page, and a piece with no file keeps the stand-in.
      attachWarmGlow(mesh, piece.type);
      continue;
    }
    const host = mesh;
    void import("./builder-models.ts").then(({ loadModel }) =>
      loadModel(model.file, model.height).then((loaded) => {
        if (host.parent !== root) {
          return;
        }
        host.clear();
        if (!swinging) {
          host.add(loaded);
        } else {
          const hinge = hingeModel(loaded);
          host.userData.hinge = hinge;
          host.add(hinge);
        }
        attachWarmGlow(host, piece.type);
      }),
    );
  }
  scene.add(root);
  savedYard = root;
  return root;
}

/**
 * Breathes the campfire and lantern lights in the saved yard.
 *
 * `time` is the hall clock in seconds. `reduced` is true when the visitor
 * asked for less motion. Returns nothing. Reduced motion holds the lights
 * steady, the same way the builder does. Does nothing when no saved yard
 * was attached. Updates the glow on the saved group.
 */
export function tickSavedGlow(time: number, reduced: boolean): void {
  if (savedYard) {
    tickWarmGlow(savedYard, time, reduced);
  }
}

/**
 * Shows or hides the cabin named built-cabin.
 *
 * `scene` is the hall scene. `shown` is true to keep the built cabin.
 * Returns nothing. Does nothing when that group is missing. Changes the
 * group's visible flag. The night sky is lifted off this group first, so
 * hiding the cabin does not hide the dome, the moon, or the stars.
 */
export function showBuiltCabin(scene: Scene, shown: boolean): void {
  const cabin = scene.getObjectByName("built-cabin");
  if (cabin) {
    cabin.visible = shown;
  }
}

/**
 * Moves the night sky onto the scene so hiding the built cabin does not hide
 * the dome, the moon, or the stars. The saved yard has no sky of its own.
 *
 * `scene` is the hall scene. Returns nothing. Does nothing when the sky is
 * missing or already a child of the scene. Reparents the night-sky group
 * with attach, so a redirected scene.add cannot drop it into the handmade
 * room.
 */
export function keepNightSky(scene: Scene): void {
  const sky = scene.getObjectByName("night-sky");
  if (sky && sky.parent !== scene) {
    scene.attach(sky);
  }
}

/**
 * Puts the moon and its halo over a placed entrance with the same offset they
 * have from the built front door, turned with that door, so the start screen
 * still shows the moon.
 *
 * `scene` is the hall scene. `door` is the placed entrance, with its saved
 * position and rotation. Returns nothing. Leaves a missing moon or halo
 * alone. Moves those meshes, and turns the halo toward a stand twelve
 * metres in front of the door.
 */
export function aimNightMoon(
  scene: Scene,
  door: { position: readonly [number, number, number]; rotation: readonly [number, number, number] },
): void {
  const origin = { x: door.position[0], z: door.position[2] };
  const yaw = door.rotation[1];
  // Same offset the built moon has from the front door, then turned with
  // the placed entrance so the start screen still frames the disc.
  const moonAt = placedPoint(origin, yaw, {
    x: -(MOON_AT.x - FRONT_DOOR_X),
    z: -(MOON_AT.z - ROOM.front),
  });
  const moon = scene.getObjectByName("night-moon");
  const halo = scene.getObjectByName("night-moon-halo");
  if (moon) {
    moon.position.set(moonAt.x, MOON_AT.y, moonAt.z);
  }
  if (halo) {
    halo.position.set(moonAt.x, MOON_AT.y, moonAt.z);
    const stand = placedPoint(origin, yaw, { x: 0, z: -12 });
    halo.lookAt(stand.x, 3, stand.z);
  }
}

/**
 * Moves the moon and its halo to a sky point, and turns the halo toward the
 * place the visitor is standing.
 *
 * `scene` is the hall scene. `at` is the moon's world point. `stand` is the
 * floor point the halo faces. Returns nothing. Leaves a missing moon or
 * halo alone. Moves those meshes. The halo looks at eye height, not at the
 * floor, so the disc stays round from the stand.
 */
function placeNightMoon(
  scene: Scene,
  at: { x: number; y: number; z: number },
  stand: { x: number; z: number },
): void {
  const moon = scene.getObjectByName("night-moon");
  const halo = scene.getObjectByName("night-moon-halo");
  if (moon) {
    moon.position.set(at.x, at.y, at.z);
  }
  if (halo) {
    halo.position.set(at.x, at.y, at.z);
    halo.lookAt(stand.x, 3, stand.z);
  }
}

/**
 * Puts the moon and its halo back over the built front door, where the empty
 * yard start screen shows them.
 *
 * `scene` is the hall scene. Returns nothing. Leaves a missing moon or halo
 * alone. Moves those meshes to MOON_AT, and turns the halo toward a stand
 * just west of the window.
 */
export function showBuiltMoon(scene: Scene): void {
  placeNightMoon(scene, MOON_AT, { x: ROOM.east - 2, z: WINDOW_Z });
}

/**
 * Puts the moon and its halo in the valley sky the patio looks at. The moon
 * over the front door sits behind that heading.
 *
 * `scene` is the hall scene. Returns nothing. Leaves a missing moon or halo
 * alone. Moves those meshes fifty-five metres along the patio look, at
 * height 22, and turns the halo toward the patio stand.
 */
export function showPatioMoon(scene: Scene): void {
  const exit = patioWalk();
  const dx = exit.look.x - exit.stand.x;
  const dz = exit.look.z - exit.stand.z;
  // A zero look would divide by zero; one keeps the moon on the stand.
  const span = Math.hypot(dx, dz) || 1;
  placeNightMoon(
    scene,
    {
      x: exit.stand.x + (dx / span) * 55,
      y: 22,
      z: exit.stand.z + (dz / span) * 55,
    },
    exit.stand,
  );
}

/**
 * The edited terrain, a blank yard when the cabin is hidden, or null so the
 * built ground stays.
 *
 * `layout` is the decoded yard, with its terrain and cabin flag. Returns
 * the saved ground when it differs from a blank yard, a blank yard when
 * the cabin is hidden and the file has no edited ground, or null so the
 * built ground stays. Does not change the layout.
 */
export function savedGround(layout: { terrain: Terrain | null; cabin: boolean }): Terrain | null {
  if (layout.terrain && terrainEdited(layout.terrain)) {
    return layout.terrain;
  }
  if (!layout.cabin) {
    // A hidden cabin still needs ground, even when the file left it flat.
    return layout.terrain ?? blankTerrain();
  }
  return null;
}

let savedWater: Group | null = null;
let savedYard: Group | null = null;

/**
 * Advances the saved water, if a yard with water was attached.
 *
 * `time` is the hall clock in seconds. Returns nothing. Does nothing when
 * no saved ground was attached. Updates the water clock and lifts the
 * surface a few steps.
 */
export function tickSavedWater(time: number): void {
  if (savedWater) {
    tickWater(savedWater, time);
  }
}

/**
 * Loads the saved yard, applies its cabin flag, and adds its pieces and ground.
 *
 * `scene` is the hall scene. Returns a promise of the placed pieces, or none
 * when the file cannot be read, so the cabin can look for a door without
 * loading the layout a second time. Unit tests have no document, and this
 * then resolves to an empty list. Adds pieces and ground to the scene,
 * hides the built cabin when the file says so, lifts the night sky, and
 * aims the moon at a placed entrance.
 */
export function attachSavedYard(scene: Scene): Promise<PlacedPiece[]> {
  if (typeof document === "undefined") {
    return Promise.resolve([]);
  }
  return Promise.all([
    import("../layouts/yard.json", { with: { type: "json" } }),
    import("./wall-lantern.ts"),
  ])
    .then(([mod, lanterns]) => {
      const decoded = decodeLayout((mod as { default: unknown }).default);
      if (!decoded.ok) {
        return [];
      }
      // Lanterns are added only when this layout has not kept them yet.
      const placed = placeAutoLanterns(decoded);
      showBuiltCabin(scene, decoded.cabin);
      // Hide the cabin after the sky is on the scene, or the dome leaves with it.
      keepNightSky(scene);
      const entrance = findPlacedDoor(placed.pieces);
      if (entrance) {
        aimNightMoon(scene, entrance);
      }
      if (placed.pieces.length > 0) {
        addSavedPieces(scene, placed.pieces, {
          /** Sitting lantern the saved post borrows. False so it sits rather than hangs. */
          lantern: () => lanterns.makeWallLantern(false).root,
        });
      }
      const ground = savedGround(decoded);
      if (ground) {
        savedWater = makeTerrainMesh(ground);
        scene.add(savedWater);
      }
      return placed.pieces;
    })
    .catch(() => []);
}
