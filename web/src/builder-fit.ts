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
 * Turns an unlit basic material into a Lambert material with the same color and map,
 * so the yard lights can shade it. A material that is already lit is returned as it
 * is.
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
 * Dims a material toward the warm night wood, flattens its shading, and keeps its
 * texture pixelated.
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
 * Scales a model to the catalog height when one is given, plants its base on the
 * ground, and runs its materials through the yard look. An empty model is left alone.
 */
export function settleModel(root: Object3D, targetHeight?: number | null): void {
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  if (!Number.isFinite(box.min.y)) {
    return;
  }
  const size = box.getSize(new Vector3());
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
