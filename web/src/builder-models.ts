import { Group, Mesh } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { settleModel } from "./builder-fit.ts";

const modelUrls = import.meta.glob("../art/builder/**/*.glb", {
  query: "?url",
  import: "default",
  eager: true,
}) as Record<string, string>;

const loader = new GLTFLoader();
const cache = new Map<string, Promise<Group>>();

/**
 * Find the bundled address of a model file.
 *
 * `model` is the catalog file name. Returns the bundled URL. Throws when no
 * bundled file ends with that name, so a catalog entry that points nowhere
 * fails loudly. Does not load the model.
 */
function modelUrl(model: string): string {
  const match = Object.entries(modelUrls).find(([path]) => path.endsWith("/" + model));
  if (!match) {
    throw new Error("Missing model " + model);
  }
  return match[1];
}

/**
 * Copy a model, including its geometry and materials.
 *
 * `template` is the settled model held in the cache. Returns a deep clone
 * whose meshes own their geometry and materials, so disposing one placed
 * piece does not blank the others. Does not change the template.
 */
function cloneModel(template: Group): Group {
  const clone = template.clone(true);
  clone.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) {
      return;
    }
    mesh.geometry = mesh.geometry.clone();
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((item) => item.clone())
      : mesh.material.clone();
  });
  return clone;
}

/**
 * Load a model once for a file and height, then return a fresh clone.
 *
 * `model` is the catalog file name and `height` is the catalog height, or
 * null to keep the model's own height. Returns a promise for a cloned,
 * settled group. The height is part of the cache key because settling bakes
 * the scale in. A missing file rejects. Caches the settled template.
 */
export function loadModel(model: string, height: number | null = null): Promise<Group> {
  const key = model + "@" + (height ?? "");
  let pending = cache.get(key);
  if (!pending) {
    pending = loader.loadAsync(modelUrl(model)).then((gltf) => {
      const root = gltf.scene;
      settleModel(root, height);
      return root;
    });
    cache.set(key, pending);
  }
  // Each caller gets its own clone so one placed piece can be disposed
  // without taking the cached template with it.
  return pending.then((template) => cloneModel(template));
}
