import {
  Box3,
  Color,
  Mesh,
  MeshLambertMaterial,
  NearestFilter,
  SRGBColorSpace,
  Vector3,
  type Material,
  type MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from "three";

const NIGHT = new Color(0.62, 0.55, 0.48);
const WARM = new Color(0.42, 0.36, 0.3);

/**
 * Turn an unlit basic material into a Lambert material the yard lights can shade.
 *
 * `material` is the source material. Returns a Lambert copy with the same
 * color, map, transparency, and side when the source is unlit, or the same
 * material when it is already lit. Does not change the source material.
 */
function asLit(material: Material): Material {
  if (material.type !== "MeshBasicMaterial") {
    return material;
  }
  const basic = material as MeshBasicMaterial;
  return new MeshLambertMaterial({
    color: basic.color.clone(),
    map: basic.map,
    transparent: basic.transparent,
    opacity: basic.opacity,
    alphaTest: basic.alphaTest,
    side: basic.side,
    flatShading: true,
  });
}

/**
 * Dim a material toward the warm night wood and keep its texture pixelated.
 *
 * `material` is the material to mute. Returns nothing. Color is multiplied
 * toward night and lerped toward warm wood, emissive is cut, shading is
 * flattened, and a map uses nearest filtering without mipmaps. Changes the
 * material in place.
 */
function muteMaterial(material: Material): void {
  const shaded = material as MeshStandardMaterial;
  if (shaded.color) {
    shaded.color.multiply(NIGHT);
    shaded.color.lerp(WARM, 0.28);
  }
  if (shaded.emissive) {
    shaded.emissive.multiplyScalar(0.35);
  }
  if ("flatShading" in shaded) {
    shaded.flatShading = true;
    shaded.needsUpdate = true;
  }
  const map = shaded.map as Texture | null;
  if (map) {
    map.magFilter = NearestFilter;
    map.minFilter = NearestFilter;
    map.generateMipmaps = false;
    map.colorSpace = SRGBColorSpace;
  }
}

/**
 * Scale a model to the catalog height, plant it on the ground, and apply the yard look.
 *
 * `root` is the loaded model and `targetHeight` is the catalog height, or
 * null or undefined to keep the model's own height. Returns nothing. An empty
 * model is left alone. Unlit materials become Lambert, then every mesh is
 * muted. Changes the model in place.
 */
export function settleModel(root: Object3D, targetHeight?: number | null): void {
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  if (!Number.isFinite(box.min.y)) {
    return;
  }
  const size = box.getSize(new Vector3());
  // Scale from the current height so a kit piece matches the catalog, then
  // measure again before planting the base on the ground.
  if (targetHeight && size.y > 0.0001) {
    root.scale.multiplyScalar(targetHeight / size.y);
    root.updateMatrixWorld(true);
  }
  const grounded = new Box3().setFromObject(root);
  root.position.y -= grounded.min.y;
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) {
      return;
    }
    const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = source.map((material) => {
      const lit = asLit(material);
      muteMaterial(lit);
      return lit;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });
}
