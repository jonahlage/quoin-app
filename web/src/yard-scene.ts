import { Box3, Group, Scene, type Object3D } from "three";
import { makePiece, pieceModel, type PieceHooks } from "./builder-pieces.ts";
import type { PlacedPiece } from "./builder-place.ts";
import { findPlacedDoor, hingePlacement, isSwingingDoor } from "./door-entry.ts";
import { makeTerrainMesh, tickWater } from "./terrain-mesh.ts";
import { blankTerrain, terrainEdited, type Terrain } from "./terrain.ts";
import { decodeLayout } from "./yard-layout.ts";

/**
 * Wraps a loaded door so its left edge is the hinge and the mesh stays put.
 * The cabin yaws this group to open the leaf.
 */
function hingeModel(model: Object3D): Group {
  model.updateMatrixWorld(true);
  const box = new Box3().setFromObject(model);
  const place = hingePlacement(box.min.x);
  const hinge = new Group();
  hinge.position.x = place.hinge;
  model.position.x += place.mesh;
  hinge.add(model);
  return hinge;
}

/**
 * Places each saved piece, then swaps in its loaded model when one exists. Returns the
 * group added to the scene.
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
      mesh.userData.shellTable = true;
    }
    const swinging = piece === door && isSwingingDoor(piece.type);
    if (swinging) {
      mesh.userData.kind = "door";
      mesh.userData.swing = true;
      mesh.userData.baseYaw = piece.rotation[1];
    }
    root.add(mesh);
    const model = pieceModel(piece.type);
    if (!model || typeof document === "undefined") {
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
          return;
        }
        const hinge = hingeModel(loaded);
        host.userData.hinge = hinge;
        host.add(hinge);
      }),
    );
  }
  scene.add(root);
  return root;
}

/**
 * Shows or hides the cabin named built-cabin.
 */
export function showBuiltCabin(scene: Scene, shown: boolean): void {
  const cabin = scene.getObjectByName("built-cabin");
  if (cabin) {
    cabin.visible = shown;
  }
}

/**
 * The edited terrain, a blank yard when the cabin is hidden, or null so the built ground
 * stays.
 */
export function savedGround(layout: { terrain: Terrain | null; cabin: boolean }): Terrain | null {
  if (layout.terrain && terrainEdited(layout.terrain)) {
    return layout.terrain;
  }
  if (!layout.cabin) {
    return layout.terrain ?? blankTerrain();
  }
  return null;
}

let savedWater: Group | null = null;

/**
 * Advances the saved water, if a yard with water was attached.
 */
export function tickSavedWater(time: number): void {
  if (savedWater) {
    tickWater(savedWater, time);
  }
}

/**
 * Loads the saved yard, applies its cabin flag, and adds its pieces and ground.
 * Resolves to those pieces, or none when the file cannot be read, so the cabin
 * can look for a door without loading the layout a second time.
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
      showBuiltCabin(scene, decoded.cabin);
      if (decoded.pieces.length > 0) {
        addSavedPieces(scene, decoded.pieces, {
          lantern: () => lanterns.makeWallLantern(false).root,
        });
      }
      const ground = savedGround(decoded);
      if (ground) {
        savedWater = makeTerrainMesh(ground);
        scene.add(savedWater);
      }
      return decoded.pieces;
    })
    .catch(() => []);
}
