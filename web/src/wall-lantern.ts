import { Box3, Group, PointLight, Vector3 } from "three";

// The old sconce was this tall, and the placements still aim at its centre.
export const WALL_LANTERN_H = 0.5;
export const WALL_LANTERN_W = (WALL_LANTERN_H * 79) / 143;
export const WALL_LANTERN_LIGHT = 2.6;

const VILLAGE_LANTERN = "medieval-village/lantern.glb";
const TRAIL_LANTERN = "elleta-camp/lantern.glb";

/**
 * Which lantern file a placement uses.
 *
 * `mounted` is true when the lantern is fixed to a wall or a post, which uses
 * the village lantern. False uses the trail lantern, for a lantern sitting on
 * a rail, a post top, a barrel, or a table. Returns the model path. Does not
 * load the file.
 */
export function lanternFile(mounted: boolean): string {
  return mounted ? VILLAGE_LANTERN : TRAIL_LANTERN;
}

/**
 * Builds the lantern and its warm light.
 *
 * `mounted` defaults to true, for a lantern on a wall or a post. Pass false
 * when the lantern sits on something instead of hanging. Returns the group,
 * the light, and a promise that settles when the mesh has loaded. The light
 * is in place immediately, and the mesh fills in once the file has loaded.
 * Adds the light to the new group.
 */
export function makeWallLantern(mounted = true): { root: Group; light: PointLight; ready: Promise<void> } {
  const root = new Group();
  const light = new PointLight(0xffa048, WALL_LANTERN_LIGHT, 3.6, 1.6);
  root.add(light);
  const ready = mountLantern(root, mounted);
  return { root, light, ready };
}

/**
 * Loads the chosen lantern and centres it on the group.
 *
 * `root` is the group that already holds the light. `mounted` chooses the
 * village or trail file. Returns when the mesh is on the group, or at once
 * when there is no document or the loaded box is empty. Placements were
 * written for the old flat sconce, whose middle sat on the group origin, so
 * the new mesh uses that same middle. Shifts the loaded model and adds it
 * to `root`.
 */
async function mountLantern(root: Group, mounted: boolean): Promise<void> {
  if (typeof document === "undefined") {
    // Unit tests have no page, and the light is already on the group.
    return;
  }
  const { loadModel } = await import("./builder-models.ts");
  const model = await loadModel(lanternFile(mounted), WALL_LANTERN_H);
  model.updateMatrixWorld(true);
  const box = new Box3().setFromObject(model);
  if (box.isEmpty()) {
    return;
  }
  // Subtract the box centre so the lantern's middle sits on the origin the
  // old sconce used, and the saved placements still aim at the flame.
  model.position.sub(box.getCenter(new Vector3()));
  root.add(model);
}
