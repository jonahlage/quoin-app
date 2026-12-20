import { Box3, Object3D, PointLight, Vector3 } from "three";
import { lanternFlicker } from "./hall-frame.ts";

const FIRES = new Set([
  "nature-campfire",
  "survival-pit",
  "twelf-fire",
  "saltwind-fire",
  "elleta-fire",
  "village-fire",
]);

const LANTERNS = new Set([
  "lantern",
  "town-lantern",
  "twelf-lantern",
  "elleta-lantern",
  "village-lantern",
]);

const FIRE_COLOR = 0xffb474;
const LANTERN_COLOR = 0xffa048;
const FIRE_BASE = 6;
const LANTERN_BASE = 2.2;
const FIRE_RANGE = 6.5;
const LANTERN_RANGE = 4.2;

/**
 * Which warm light a piece should carry.
 *
 * `type` is the piece catalog name. Returns `"fire"` for a campfire, `"lantern"`
 * for a lantern, or null when the piece stays unlit. Fires burn hotter and
 * further than lanterns. The harbor lamp and the torch are different pieces,
 * so they stay unlit here. Does not add a light.
 */
export function glowKind(type: string): "fire" | "lantern" | null {
  if (FIRES.has(type)) {
    return "fire";
  }
  if (LANTERNS.has(type)) {
    return "lantern";
  }
  return null;
}

/**
 * The first point light already in the piece, so a lantern that brought its own
 * flame is reused instead of stacking a second light on it.
 *
 * `host` is the piece root. Returns that light, or null when the piece has
 * none. Walks the piece. Does not add or move a light.
 */
function existingLight(host: Object3D): PointLight | null {
  let found: PointLight | null = null;
  host.traverse((node) => {
    if (found === null && node instanceof PointLight) {
      found = node;
    }
  });
  return found;
}

/**
 * Puts a warm point light on a campfire or a lantern.
 *
 * `host` is the piece root. `type` is the catalog name. Returns nothing.
 * Does nothing when the piece is not a fire or a lantern. The light is named
 * warm-glow so a later model swap can find it, and each piece gets its own
 * phase so they do not pulse together. Reuses a light the model already
 * brought. A new light is placed from the piece bounds, or at a fallback
 * height when the box is empty. Adds the light to `host` when it is new.
 */
export function attachWarmGlow(host: Object3D, type: string): void {
  const kind = glowKind(type);
  if (!kind) {
    return;
  }
  const existing = existingLight(host);
  const light = existing ?? new PointLight(
    kind === "fire" ? FIRE_COLOR : LANTERN_COLOR,
    kind === "fire" ? FIRE_BASE : LANTERN_BASE,
    kind === "fire" ? FIRE_RANGE : LANTERN_RANGE,
    2,
  );
  light.name = "warm-glow";
  light.castShadow = false;
  if (typeof light.userData.base !== "number") {
    light.userData.base = light.intensity;
  }
  if (typeof light.userData.phase !== "number") {
    light.userData.phase = Math.random() * Math.PI * 2;
  }
  if (!existing) {
    host.add(light);
    host.updateMatrixWorld(true);
    const box = new Box3().setFromObject(host);
    const height = box.max.y - box.min.y;
    if (box.isEmpty() || height < 0.05) {
      // A missing or paper-thin model still needs a flame height, so the
      // light sits just above the piece origin.
      light.position.set(0, kind === "fire" ? 0.35 : 0.45, 0);
    } else {
      // Fire sits a little above the middle of the pile. A lantern sits
      // higher, near the glass, so the glow comes from the flame.
      const lift = (box.max.y - box.min.y) * (kind === "fire" ? 0.55 : 0.62);
      const world = new Vector3(
        (box.min.x + box.max.x) / 2,
        box.min.y + lift,
        (box.min.z + box.max.z) / 2,
      );
      light.position.copy(host.worldToLocal(world));
    }
  }
}

/**
 * Breathes every warm-glow light under root.
 *
 * `root` is the scene or piece to walk. `time` is the animation clock.
 * `reduced` is true when motion should stay still. Returns nothing. Reduced
 * motion holds the resting intensity, so the flame stays lit without a
 * flicker. Writes each matching light's intensity.
 */
export function tickWarmGlow(root: Object3D, time: number, reduced: boolean): void {
  root.traverse((node) => {
    if (node.name !== "warm-glow" || !(node instanceof PointLight)) {
      return;
    }
    const base = Number(node.userData.base ?? node.intensity);
    const phase = Number(node.userData.phase ?? 0);
    node.intensity = reduced ? base : base * lanternFlicker(time, phase);
  });
}
