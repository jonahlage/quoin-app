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
 * Finds the bundled address of a model file. A missing file throws, so a catalog entry
 * that points nowhere fails loudly.
 */
function modelUrl(model: string): string {
  const match = Object.entries(modelUrls).find(([path]) => path.endsWith("/" + model));
  if (!match) {
    throw new Error("Missing model " + model);
  }
  return match[1];
}

/**
 * Copies a model, including its geometry and materials, so disposing one placed piece
 * does not blank the others.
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
 * Loads a model once for a file and height, settles that copy, and returns a fresh
 * clone each time. The height is part of the cache key because settling bakes the
 * scale in.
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
  return pending.then((template) => cloneModel(template));
}
