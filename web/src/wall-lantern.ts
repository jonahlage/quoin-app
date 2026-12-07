import {
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  PointLight,
  SRGBColorSpace,
  TextureLoader,
} from "three";
import lanternUrl from "../art/hall/wall-lantern.png";

// The interior sconce: a side-view cutout, wall plate on local +x, glass to the left.
export const WALL_LANTERN_H = 0.5;
export const WALL_LANTERN_W = (WALL_LANTERN_H * 79) / 143;
export const WALL_LANTERN_LIGHT = 2.6;

// The glass cage is the left of the cutout. The wall plate and bracket arm sit to its right.
const GLASS_U0 = 4 / 79;
const GLASS_U1 = 53 / 79;

/**
 * Build the interior sconce from the side-view cutout, glass to the left and the
 * wall plate to the right, with a warm point light at the glass. Pass false to
 * crop the cutout down to the glass cage, leaving the plate and the bracket arm
 * out.
 */
export function makeWallLantern(bracket = true): { root: Group; light: PointLight } {
  const map = new TextureLoader().load(lanternUrl);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  const span = bracket ? 1 : GLASS_U1 - GLASS_U0;
  const width = WALL_LANTERN_W * span;
  const geometry = new PlaneGeometry(width, WALL_LANTERN_H);
  if (!bracket) {
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i += 1) {
      uv.setX(i, GLASS_U0 + uv.getX(i) * (GLASS_U1 - GLASS_U0));
    }
  }
  const root = new Group();
  const mesh = new Mesh(
    geometry,
    new MeshLambertMaterial({
      map,
      alphaTest: 0.5,
      side: DoubleSide,
      emissive: 0x9a6a3a,
      emissiveMap: map,
    }),
  );
  root.add(mesh);
  const light = new PointLight(0xffa048, WALL_LANTERN_LIGHT, 3.6, 1.6);
  light.position.set(bracket ? -WALL_LANTERN_W * 0.2 : 0, -0.08, 0.12);
  root.add(light);
  return { root, light };
}
