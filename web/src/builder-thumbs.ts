import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { isPieceId, makePiece, pieceModel, type PieceId } from "./builder-pieces.ts";

const SIZE = 160;

/**
 * Free a thumbnail's geometry and materials after its picture is taken.
 *
 * `root` is the piece that was just drawn. Returns nothing. Walks the tree
 * and disposes each mesh geometry and material, so the tray does not keep
 * every model on the GPU. Changes those GPU resources.
 */
function disposeObject(root: Object3D): void {
  root.traverse((node) => {
    const mesh = node as Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) {
      for (const item of material) {
        item.dispose();
      }
    } else {
      material?.dispose();
    }
  });
}

/**
 * Move the camera so the piece fills the thumbnail with a margin around it.
 *
 * `camera` is the thumbnail camera and `object` is the piece. Returns
 * nothing. Sets the camera position, look-at, and near and far planes from
 * the piece size, so a tree and a small prop both draw. Changes the camera.
 */
function frame(camera: PerspectiveCamera, object: Object3D): void {
  const box = new Box3().setFromObject(object);
  const size = box.getSize(new Vector3());
  const center = box.getCenter(new Vector3());
  // A floor of 0.4 keeps a tiny prop from filling the lens, and 1.35 leaves a
  // margin so the piece is not cropped.
  const radius = Math.max(size.x, size.y, size.z, 0.4) * 0.5;
  const distance = (radius / Math.tan((camera.fov * Math.PI) / 360)) * 1.35;
  camera.position.set(center.x + distance * 0.75, center.y + distance * 0.4, center.z + distance);
  camera.near = Math.max(0.05, distance / 50);
  camera.far = distance * 8;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

/**
 * Draw a picture onto each tray button.
 *
 * `root` is the tray or another parent that holds the piece buttons. Returns
 * nothing. The hand-built shape is drawn first, and the model file replaces
 * it when the piece has one. If drawing is unavailable, or a picture fails,
 * the button keeps its name. Does nothing when there is no document. Creates
 * a canvas and a renderer, and writes each picture onto the button image.
 */
export function paintTrayThumbs(root: ParentNode): void {
  if (typeof document === "undefined") {
    return;
  }
  const canvas = document.createElement("canvas");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene();
  scene.background = new Color(0x1a120c);
  const camera = new PerspectiveCamera(28, 1, 0.05, 40);
  scene.add(new AmbientLight(0x8aa4c0, 0.9));
  const sun = new DirectionalLight(0xffe2b0, 1.25);
  sun.position.set(3, 5, 2);
  scene.add(sun);
  let tail = Promise.resolve();
  /**
   * Queue one picture on the shared renderer.
   *
   * `id` is the piece, `img` is the button image, and `modeled` is whether to
   * draw the model file. Returns nothing. Two pieces are never drawn at once.
   * An image that has left the page is skipped. Writes the picture onto the
   * image when drawing succeeds.
   */
  const shoot = (id: PieceId, img: HTMLImageElement, modeled: boolean): void => {
    tail = tail
      .then(async () => {
        if (!img.isConnected) {
          return;
        }
        const object = modeled ? await loadModeled(id) : await loadPlain(id);
        if (!object) {
          return;
        }
        scene.add(object);
        frame(camera, object);
        renderer.render(scene, camera);
        img.src = canvas.toDataURL("image/png");
        scene.remove(object);
        disposeObject(object);
      })
      .catch(() => {
        // The name stays on the button when a picture cannot be drawn.
      });
  };
  for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>("button"))) {
    const id = button.dataset.piece ?? "";
    const img = button.querySelector("img");
    if (!isPieceId(id) || !img) {
      continue;
    }
    shoot(id, img, false);
    if (pieceModel(id)) {
      shoot(id, img, true);
    }
  }
}

/**
 * Build the hand-made mesh for a tray picture.
 *
 * `id` is the piece. Returns the mesh. The lamp post waits for the trail
 * lantern that sits on it, so the tray picture shows that lantern. Other
 * pieces use the catalog mesh. Does not draw the picture.
 */
async function loadPlain(id: PieceId): Promise<Object3D> {
  if (id !== "lantern") {
    return makePiece(id);
  }
  const { makeWallLantern } = await import("./wall-lantern.ts");
  const lamp = makeWallLantern(false);
  await lamp.ready;
  return makePiece(id, {
    /**
     * Hand the waiting trail lantern to the post.
     *
     * Takes no parameters. Returns the lantern root that finished loading.
     * The lamp post uses this so the tray picture shows that lantern.
     * Does not load or dispose the lantern.
     */
    lantern: () => lamp.root
  });
}

/**
 * Load the settled model for a piece.
 *
 * `id` is the piece. Returns the loaded model, or null when the piece is
 * hand-built and has no file, so the plain picture stands. Does not draw the
 * picture.
 */
async function loadModeled(id: PieceId): Promise<Object3D | null> {
  const model = pieceModel(id);
  if (!model) {
    return null;
  }
  const { loadModel } = await import("./builder-models.ts");
  return loadModel(model.file, model.height);
}
