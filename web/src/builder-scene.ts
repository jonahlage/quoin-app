import {
  AmbientLight,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Clock,
  Color,
  DirectionalLight,
  Fog,
  DoubleSide,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NoToneMapping,
  Object3D,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { buildOutside } from "./outside";
import { ROOM } from "./hall-frame";
import { findPlacedDoor } from "./door-entry.ts";
import { attachWarmGlow, tickWarmGlow } from "./piece-glow.ts";
import { acceptPieces, canAddPiece, makePiece, isPieceId, matchesClear, pieceModel, PIECES, type PieceId } from "./builder-pieces";
import { brushedLine, copiedLine, duplicatedLine, groundToolLine, handleLine, historyLine, keysLine, lookedLine, lookAt, pastedLine, pickLine, placedLine, removedLine, scatteredLine, turnedLine } from "./builder-notes";
import { loadModel } from "./builder-models.ts";
import {
  blankYard,
  copiedPieces,
  duplicatePieces,
  duplicateStep,
  hitsGizmoHandle,
  pastePieces,
  emptyStack,
  hideBuiltCabin,
  pushEdit,
  redoEdit,
  removeMatching,
  restoreBuiltCabin,
  seatPiece,
  selectedLine,
  selectionEmissive,
  toggleSelection,
  turnPiece,
  undoEdit as undoYard,
  builderClickAction,
  nextPickedTile,
  pieceFromTransform,
  type EditStack,
  type YardSnapshot,
} from "./builder-edit.ts";
import { farEnough, scatterSample } from "./builder-scatter.ts";
import {
  GRID_METERS,
  groundHit,
  dragSnapStep,
  nextSnapMode,
  placeHeight,
  placePiece,
  snapAxis,
  snapGridLines,
  snapLabel,
  snapLine,
  snapStep,
  type PlacedPiece,
  type SnapMode,
} from "./builder-place";
import { makeTerrainMesh, tickWater } from "./terrain-mesh.ts";
import {
  applyBrush,
  blankTerrain,
  cloneTerrain,
  GROUND_TOOLS,
  heightAt,
  isBrush,
  setWaterLevel,
  TERRAIN_N,
  TERRAIN_STEP,
  terrainEdited,
  type BrushKind,
  type Terrain,
} from "./terrain.ts";
import { makeWallLantern } from "./wall-lantern";
import { KEYS_SHEET_STORAGE, gridLine, keysSheetOpen, keysSheetValue } from "./builder-keys.ts";
import { NIGHT_STORAGE, nightLine, nightLook, nightOn, nightValue, starField } from "./builder-night.ts";
import { showBuiltCabin } from "./yard-scene.ts";
import {
  applyFly,
  blendFly,
  BUILDER_START,
  doorStartState,
  flyFromKeys,
  focusOnTarget,
  holdOverYard,
  invertedWheelDelta,
  lookFromDrag,
  moveFromKeys,
  orbitFromDrag,
  panFromDrag,
  walkOnGround,
  yardSight,
  zoomToward,
  type FlyKeys,
  type FlyState,
} from "./fly-camera";

const WALK_SPEED = 6;
/** How long Look at selection takes to settle. */
const LOOK_MS = 680;

/**
 * The live yard, and the operations the page uses to read it, replace it, and hear
 * that it changed.
 */
export type BuilderView = {
  pieces(): PlacedPiece[];
  terrain(): Terrain;
  cabin(): boolean;
  load(next: readonly PlacedPiece[], keepHistory?: boolean, nextTerrain?: Terrain | null, nextCabin?: boolean): void;
  blank(next?: YardSnapshot): void;
  clearMatching(choice: string): number;
  removeCabin(): boolean;
  restoreCabin(): boolean;
  onChange(listener: () => void): void;
};

/**
 * Builds the yard on the canvas: sky, lights, ground, pieces, camera, and tools, then
 * keeps drawing it.
 *
 * `canvas` is the builder view. Returns the handle the page saves and loads
 * through. Starts the draw loop, listens for keys and pointer, and writes the
 * scene. Throws nothing of its own.
 */
export function mountBuilderScene(canvas: HTMLCanvasElement): BuilderView {
  const scene = new Scene();
  const day = nightLook(false);
  const outdoor = new Color(day.background);
  scene.background = outdoor;
  const sight = yardSight(TERRAIN_N * TERRAIN_STEP);
  scene.fog = new Fog(day.fog, sight.near, sight.far);
  const ambient = new AmbientLight(0x7c6858, 0.3);
  const skyLight = new HemisphereLight(0xb09c88, 0x2a1e16, 1.6);
  scene.add(ambient);
  scene.add(skyLight);
  const moon = new DirectionalLight(0x9db2d8, day.moonlight);
  moon.position.set(2.4, 13.2, -6);
  scene.add(moon);

  const extras = buildOutside(scene);
  let skyDome: Mesh | null = null;
  scene.traverse((node) => {
    // The outside sky is the large sphere. Night later tints that mesh.
    if (node instanceof Mesh && node.geometry instanceof SphereGeometry && node.geometry.parameters.radius > 100) {
      skyDome = node;
    }
  });
  const stars = new Points(
    new BufferGeometry(),
    new PointsMaterial({ color: 0xfff4d0, size: 2, sizeAttenuation: false, fog: false }),
  );
  stars.geometry.setAttribute("position", new BufferAttribute(starField(nightLook(true).stars, 90), 3));
  stars.visible = false;
  scene.add(stars);
  let night = false;
  try {
    night = nightOn(localStorage.getItem(NIGHT_STORAGE));
  } catch {
    night = false;
  }
  applyNight(night);
  const lines = snapGridLines(TERRAIN_N * TERRAIN_STEP);
  const grid = new GridHelper(lines.size, lines.divisions, 0xe8c48c, 0x6e5a48);
  grid.position.y = 0.03;
  grid.visible = false;
  /**
   * Ignores ray hits on the grid so a yard click still lands on the ground or a piece.
   *
   * Takes the raycaster arguments Three.js passes. Returns nothing. Leaves the
   * intersection list unchanged.
   */
  grid.raycast = () => {};
  scene.add(grid);
  const placedRoot = new Group();
  scene.add(placedRoot);
  const pieces: PlacedPiece[] = [];
  let terrain = blankTerrain();
  let cabinShown = true;
  let edits: EditStack = emptyStack();
  let dirty = false;
  let changeListener: (() => void) | null = null;
  let terrainMesh: Group | null = null;
  let brush: BrushKind | null = null;
  let selection: number[] = [];
  let cabinSelected = false;
  const markerGeometry = new RingGeometry(0.35, 0.5, 4);
  const markerMaterial = new MeshBasicMaterial({ color: 0xe8c48c, side: DoubleSide });
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const camera = new PerspectiveCamera(48, 1, 0.08, sight.cameraFar);
  let state: FlyState = { ...BUILDER_START };
  /**
   * Keeps the camera over the yard, then aims it.
   *
   * `next` is the pose to apply. Returns nothing. A drag or a key can walk past
   * the terrain, and this pulls the camera back. Writes `state` and the camera.
   */
  function setView(next: FlyState): void {
    state = holdOverYard(next);
    applyFly(camera, state);
  }
  applyFly(camera, state);
  const gizmo = new TransformControls(camera, canvas);
  gizmo.setSize(0.85);
  gizmo.enabled = false;
  scene.add(gizmo.getHelper());
  let gizmoMode: "translate" | "rotate" | "scale" = "translate";
  let gizmoHost: Object3D | null = null;
  let dragPoses: {
    index: number;
    position: [number, number, number];
    rotationY: number;
    scale: [number, number, number];
  }[] = [];

  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  /**
   * Matches the camera and the drawing buffer to the canvas.
   *
   * Takes no parameters. Returns nothing. A canvas that has not been laid out
   * yet is skipped, so a hidden view does not collapse the aspect. Writes the
   * camera aspect and the renderer size.
   */
  function resize(): void {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 2 || height < 2) {
      return;
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  resize();
  const observer = new ResizeObserver(() => {
    resize();
  });
  observer.observe(canvas);

  const keys: FlyKeys = { forward: false, back: false, left: false, right: false, up: false, down: false };
  let stance: "build" | "walk" = "build";
  let flying = false;
  let look: { from: FlyState; to: FlyState; start: number } | null = null;
  /**
   * Records which walk and fly keys are held.
   *
   * `code` is the KeyboardEvent code and `down` is whether the key is held.
   * Returns nothing. The other shortcuts are handled on the key press itself.
   * Writes the `keys` flags.
   */
  const setKey = (code: string, down: boolean): void => {
    if (code === "KeyW") {
      keys.forward = down;
    } else if (code === "KeyA") {
      keys.left = down;
    } else if (code === "KeyS") {
      keys.back = down;
    } else if (code === "KeyD") {
      keys.right = down;
    } else if (code === "Space") {
      keys.up = down;
    } else if (code === "KeyC") {
      keys.down = down;
    }
  };

  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) {
      return;
    }
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
      shiftHeld = true;
      applyArrowSnap();
    }
    if (event.repeat) {
      setKey(event.code, true);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.code === "KeyC") {
      event.preventDefault();
      copySelected();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.code === "KeyV") {
      event.preventDefault();
      pasteClipboard();
      return;
    }
    if (event.key === "?" || (event.shiftKey && event.code === "Slash")) {
      event.preventDefault();
      toggleKeys(undefined, true);
      return;
    }
    if (event.code === "Escape") {
      const ask = document.querySelector<HTMLElement>("#builder-blank-ask");
      if (ask && !ask.hidden) {
        return;
      }
      if (armed) {
        clearPick();
        note(pickLine(null));
        return;
      }
      toggleKeys(false, true);
      return;
    }
    if (event.code === "KeyV" && !event.ctrlKey && !event.metaKey) {
      setStance(stance === "build" ? "walk" : "build");
      return;
    }
    if (event.code === "KeyG") {
      setFlying(!flying);
      return;
    }
    if (event.code === "KeyF") {
      event.preventDefault();
      focusSelected();
      return;
    }
    if (event.code === "Space" && (flying || stance === "walk")) {
      event.preventDefault();
    }
    if (event.code === "Digit1") {
      setGizmoMode("translate");
      return;
    }
    if (event.code === "Digit2") {
      setGizmoMode("rotate");
      return;
    }
    if (event.code === "Digit3") {
      setGizmoMode("scale");
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.code === "KeyD") {
      event.preventDefault();
      duplicateSelected();
      return;
    }
    if (event.code === "KeyH" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      grid.visible = !grid.visible;
      note(gridLine(grid.visible));
      return;
    }
    if (event.code === "KeyT" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      cycleSnap();
      return;
    }
    if (event.code === "KeyN" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      applyNight(!night);
      note(nightLine(night));
      return;
    }
    if (event.code === "KeyR") {
      turnSelected();
      return;
    }
    if (event.code === "Delete" || event.code === "Backspace") {
      event.preventDefault();
      if (cabinSelected) {
        removeBuiltCabin();
      } else {
        deleteSelected();
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.code === "KeyY") {
      event.preventDefault();
      redoYardEdit();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.code === "KeyZ") {
      event.preventDefault();
      if (event.shiftKey) {
        redoYardEdit();
      } else {
        undoYardEdit();
      }
      return;
    }
    setKey(event.code, true);
  });
  window.addEventListener("keyup", (event) => {
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
      shiftHeld = false;
      applyArrowSnap();
    }
    setKey(event.code, false);
  });
  window.addEventListener("blur", () => {
    keys.forward = false;
    keys.back = false;
    keys.left = false;
    keys.right = false;
    keys.up = false;
    keys.down = false;
    shiftHeld = false;
    applyArrowSnap();
  });

  /**
   * Switches the sky, fog, lights, stars, and the night button between night and day,
   * and remembers the choice in this browser.
   *
   * `on` is whether night is showing. Returns nothing. Writes the scene, the
   * night button, and localStorage.
   */
  function applyNight(on: boolean): void {
    night = on;
    const look = nightLook(on);
    scene.background = new Color(look.background);
    scene.fog = new Fog(look.fog, sight.near, sight.far);
    moon.intensity = look.moonlight;
    ambient.intensity = on ? 0.12 : 0.3;
    skyLight.intensity = on ? 0.55 : 1.6;
    stars.visible = on;
    if (skyDome) {
      const material = skyDome.material;
      if (material instanceof MeshBasicMaterial) {
        material.color.set(on ? 0x243454 : 0xffffff);
      }
    }
    const button = document.querySelector("#builder-night");
    button?.setAttribute("aria-pressed", on ? "true" : "false");
    button?.classList.toggle("is-on", on);
    try {
      localStorage.setItem(NIGHT_STORAGE, nightValue(on));
    } catch {
      // The sky still changes for this visit.
    }
  }

  /**
   * Puts a status line under the view.
   *
   * `text` is the line to show. Returns nothing. A missing note is left alone.
   */
  function note(text: string): void {
    const line = document.querySelector("#builder-note");
    if (line) {
      line.textContent = text;
    }
  }

  /**
   * Opens or collapses the keys sheet and remembers which.
   *
   * `force` is true to open it, false to collapse it, or left out to flip it.
   * `speak` is whether to say the change, defaulting to false. Returns nothing.
   * A spoken change says which, and the first paint on arrival stays quiet.
   * Writes the panel, the toggle, and localStorage.
   */
  function toggleKeys(force?: boolean, speak = false): void {
    const panel = document.querySelector<HTMLElement>("#builder-keys");
    if (!panel) {
      return;
    }
    const wasOpen = !panel.classList.contains("is-collapsed");
    const open = force === undefined ? !wasOpen : force;
    panel.hidden = false;
    panel.classList.toggle("is-collapsed", !open);
    const button = document.querySelector("#builder-keys-toggle");
    button?.setAttribute("aria-expanded", open ? "true" : "false");
    if (button) {
      button.textContent = open ? "Hide" : "Keys";
    }
    try {
      localStorage.setItem(KEYS_SHEET_STORAGE, keysSheetValue(open));
    } catch {
      // The list still changes for this visit.
    }
    if (speak && open !== wasOpen) {
      note(keysLine(open));
    }
  }

  document.querySelector("#builder-night")?.addEventListener("click", () => {
    applyNight(!night);
    note(nightLine(night));
  });

  try {
    toggleKeys(keysSheetOpen(localStorage.getItem(KEYS_SHEET_STORAGE)));
  } catch {
    toggleKeys(true);
  }

  /**
   * Paints the walk and fly buttons from the current stance, then updates the gizmo,
   * which stays hidden while walking.
   *
   * Takes no parameters. Returns nothing. Writes the walk and fly buttons and
   * syncs the gizmo.
   */
  function paintStance(): void {
    const walk = document.querySelector("#builder-walk");
    const fly = document.querySelector("#builder-fly");
    walk?.setAttribute("aria-pressed", stance === "walk" ? "true" : "false");
    walk?.classList.toggle("is-on", stance === "walk");
    fly?.setAttribute("aria-pressed", flying ? "true" : "false");
    fly?.classList.toggle("is-on", flying);
    syncGizmo();
  }

  /**
   * Switches between building and walking.
   *
   * `next` is the stance to enter. Returns nothing. Walking turns flight off
   * and puts the camera at eye height on the ground. Drops any look glide.
   * Writes stance, camera, and the note.
   */
  function setStance(next: "build" | "walk"): void {
    stance = next;
    look = null;
    if (stance === "walk") {
      flying = false;
      // 1.65 m is eye height above the ground under the camera.
      state = holdOverYard({ ...state, y: heightAt(terrain, state.x, state.z) + 1.65 });
      applyFly(camera, state);
      note("Walking.");
    } else {
      note("Building.");
    }
    paintStance();
  }

  /**
   * Turns flight on or off while building.
   *
   * `next` is whether flight was asked for. Returns nothing. A walk stays a
   * walk, because flight is only the building camera. Writes `flying`, the
   * note, and the stance buttons.
   */
  function setFlying(next: boolean): void {
    flying = stance === "build" && next;
    note(flying ? "Flying." : stance === "walk" ? "Walking." : "Building.");
    paintStance();
  }

  /**
   * Glides the camera onto a pose.
   *
   * `goal` is the pose to settle on. Returns nothing. Reduced motion jumps. A
   * drag, a wheel, or a step drops the glide so it does not fight the builder.
   * Writes `look` or the camera.
   */
  function beginLook(goal: FlyState): void {
    const to = holdOverYard(goal);
    if (reduceMotion) {
      look = null;
      setView(to);
      return;
    }
    look = { from: { ...state }, to, start: performance.now() };
  }

  /**
   * Aims the camera at the selected piece, or at the cabin when that is selected.
   *
   * Takes no parameters. Returns nothing. Nothing selected says so. Starts a
   * look glide and writes the note.
   */
  function focusSelected(): void {
    const index = primary();
    const piece = index === null ? undefined : pieces[index];
    const which = lookAt(piece !== undefined, cabinSelected && cabinShown);
    if (which === "piece" && piece) {
      beginLook(focusOnTarget(state, {
        x: piece.position[0],
        y: piece.position[1],
        z: piece.position[2],
      }));
      return;
    }
    if (which === "cabin") {
      const body = scene.getObjectByName("cabin-body");
      if (body) {
        // Local point on the cabin front, then lifted into world space.
        const point = new Vector3(0, 0.2, 7.2);
        body.localToWorld(point);
        beginLook(focusOnTarget(state, { x: point.x, y: point.y, z: point.z }));
        note(lookedLine("cabin"));
        return;
      }
    }
    note(lookedLine("none"));
  }

  const raycaster = new Raycaster();
  const ndc = new Vector2();
  let armed: PieceId | null = null;
  let snapMode: SnapMode = "full";
  let shiftHeld = false;

  /**
   * Frees a group's geometry and materials.
   *
   * `root` is the group to dispose. Returns nothing. The selection ring is
   * shared by every piece, so it is taken off first and not disposed. Disposes
   * GPU resources on the remaining meshes.
   */
  function disposeObject(root: Group): void {
    root.getObjectByName("builder-selected")?.removeFromParent();
    root.traverse((node) => {
      if (node.name === "builder-selected") {
        return;
      }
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
   * Detaches the gizmo and removes every placed mesh, so a newly loaded yard does not
   * keep the previous pieces.
   *
   * Takes no parameters. Returns nothing. Empties `placedRoot` and `pieces`.
   */
  function clearPlaced(): void {
    gizmo.detach();
    gizmoHost = null;
    for (const child of [...placedRoot.children]) {
      child.getObjectByName("builder-selected")?.removeFromParent();
      disposeObject(child as Group);
      placedRoot.remove(child);
    }
    pieces.length = 0;
  }

  /**
   * The last selected piece, which is the one the gizmo attaches to.
   *
   * Takes no parameters. Returns that index, or null when the selection is
   * empty. Does not change the selection.
   */
  function primary(): number | null {
    const index = selection[selection.length - 1];
    return index === undefined ? null : index;
  }

  /**
   * Adds a piece mesh at its stored transform.
   *
   * `placed` is the piece to show. Returns nothing. A model piece shows the
   * stand-in first, then swaps in the file when that file loads. Pushes onto
   * `pieces` and `placedRoot`.
   */
  function addPlaced(placed: PlacedPiece): void {
    const mesh = makePiece(placed.type, {
      /**
       * Builds the unlit wall lantern mesh that a lantern piece shows.
       *
       * Takes no parameters. Returns the lantern root.
       */
      lantern: () => makeWallLantern(false).root,
    });
    mesh.position.set(placed.position[0], placed.position[1], placed.position[2]);
    mesh.rotation.set(placed.rotation[0], placed.rotation[1], placed.rotation[2]);
    mesh.scale.set(placed.scale[0], placed.scale[1], placed.scale[2]);
    placedRoot.add(mesh);
    pieces.push(placed);
    const model = pieceModel(placed.type);
    if (!model) {
      attachWarmGlow(mesh, placed.type);
      return;
    }
    void loadModel(model.file, model.height)
      .then((loaded) => {
        if (mesh.parent !== placedRoot) {
          disposeObject(loaded);
          return;
        }
        for (const child of [...mesh.children]) {
          if (child.name === "builder-selected") {
            continue;
          }
          disposeObject(child as Group);
          mesh.remove(child);
        }
        mesh.add(loaded);
        attachWarmGlow(mesh, placed.type);
        if (selection.includes(placedRoot.children.indexOf(mesh))) {
          paintPieceGlow(mesh, true);
        }
      })
      .catch(() => {
        // The stand-in stays so the yard still shows a piece.
      });
  }

  /**
   * The catalog name for a piece id, or Piece when the id is not in the catalog.
   *
   * `type` is the piece id. Returns the label. Does not change the yard.
   */
  function pieceLabel(type: string): string {
    return PIECES.find((piece) => piece.id === type)?.label ?? "Piece";
  }

  /**
   * Tells the visitor this piece is already in the yard, so a second copy is refused.
   *
   * `type` is the piece id. Returns nothing. The table and the fireplace are
   * the pieces that can only be placed once. Writes the note.
   */
  function sayAlreadyPlaced(type: string): void {
    const note = document.querySelector("#builder-note");
    const label = pieceLabel(type).toLowerCase();
    if (note) {
      note.textContent = `There is already a ${label}.`;
    }
  }

  /**
   * Speaks when a paste or a duplicate dropped a one-of-a-kind piece the yard already holds.
   *
   * `wanted` is the copies that were asked for and `kept` is the copies that
   * were accepted. Returns nothing. Writes the note when a table or fireplace
   * was dropped.
   */
  function sayRefusedCopies(wanted: readonly { type: string }[], kept: readonly { type: string }[]): void {
    for (const type of ["table", "fireplace"]) {
      if (wanted.some((piece) => piece.type === type) && !kept.some((piece) => piece.type === type)) {
        sayAlreadyPlaced(type);
      }
    }
  }

  /**
   * Places one piece where the pointer lands and selects it.
   *
   * `clientX` and `clientY` are the pointer, and `type` is the piece id.
   * Returns false when the pointer misses both a build and the ground, so the
   * pick can stay, or when the id is unknown or a second table or fireplace is
   * refused. A hit on a placed build rests the new piece on that build's top.
   * Empty ground sits it on the terrain. Records undo, adds the piece, and
   * selects it.
   */
  function tryPlace(clientX: number, clientY: number, type: string): boolean {
    if (!isPieceId(type)) {
      return false;
    }
    if (!canAddPiece(type, pieces)) {
      sayAlreadyPlaced(type);
      return false;
    }
    const support = supportUnderPointer(clientX, clientY);
    const ground = support ? null : pointerGround(clientX, clientY);
    if (!support && !ground) {
      return false;
    }
    const point = support ?? ground;
    if (!point) {
      return false;
    }
    // A stacked piece uses the support top. Empty ground uses the sculpted height.
    const y = placeHeight(support ? support.top : null, 0, ground ? heightAt(terrain, ground.x, ground.z) : 0);
    rememberNow();
    const step = snapStep(snapMode);
    const placed = placePiece(type, point, y, step !== null, step ?? GRID_METERS);
    // Ground placement seats the piece on the terrain. A stacked piece keeps the support height.
    addPlaced(support ? placed : seat(placed));
    selection = [pieces.length - 1];
    note(placedLine(pieceLabel(type)));
    cabinSelected = false;
    clearCabinMarker();
    document.querySelector("#builder-remove-cabin")?.classList.remove("is-on");
    showMarker();
    return true;
  }

  /**
   * Tints a placed piece while it is selected, and restores the stored color when it
   * is not.
   *
   * `root` is the piece mesh and `selected` is whether it is chosen. Returns
   * nothing. The selection ring is shared, so it is left alone. Writes emissive
   * on materials that have it, and remembers the base color the first time.
   */
  function paintPieceGlow(root: Object3D, selected: boolean): void {
    root.traverse((node) => {
      if (node.name === "builder-selected") {
        return;
      }
      const mesh = node as Mesh;
      if (!mesh.isMesh) {
        return;
      }
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!material || !("emissive" in material)) {
          continue;
        }
        const emissive = (material as { emissive?: { getHex(): number; setHex(hex: number): void } }).emissive;
        if (!emissive) {
          continue;
        }
        if (typeof material.userData.selectionBase !== "number") {
          material.userData.selectionBase = emissive.getHex();
        }
        emissive.setHex(selectionEmissive(material.userData.selectionBase, selected));
      }
    });
  }

  /**
   * Draws a ring under each selected piece and attaches the gizmo to the last one.
   *
   * Takes no parameters. Returns nothing. Clears old rings and glow, then
   * paints the current selection.
   */
  function showMarker(): void {
    for (const child of placedRoot.children) {
      child.getObjectByName("builder-selected")?.removeFromParent();
      paintPieceGlow(child, false);
    }
    for (const index of selection) {
      const host = placedRoot.children[index];
      if (!host) {
        continue;
      }
      const ring = new Mesh(markerGeometry, markerMaterial);
      ring.name = "builder-selected";
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      host.add(ring);
      paintPieceGlow(host, true);
    }
    syncGizmo();
  }

  /**
   * Copies a piece's stored position, rotation, and scale onto its mesh.
   *
   * `index` is the piece in `pieces` and `placedRoot`. Returns nothing. Writes
   * the mesh transform.
   */
  function applyTransform(index: number): void {
    const piece = pieces[index];
    const mesh = placedRoot.children[index];
    mesh.position.set(piece.position[0], piece.position[1], piece.position[2]);
    mesh.rotation.set(piece.rotation[0], piece.rotation[1], piece.rotation[2]);
    mesh.scale.set(piece.scale[0], piece.scale[1], piece.scale[2]);
  }

  /**
   * Chooses move, rotate, or scale, says which set is on, paints that tool button,
   * and applies the snap the mode uses.
   *
   * `mode` is the gizmo mode. Returns nothing. Writes `gizmoMode`, the note,
   * the tool buttons, and the gizmo.
   */
  function setGizmoMode(mode: "translate" | "rotate" | "scale"): void {
    gizmoMode = mode;
    note(handleLine(mode));
    const ids = { translate: "builder-move", rotate: "builder-rotate", scale: "builder-scale" };
    for (const [name, id] of Object.entries(ids)) {
      const button = document.querySelector(`#${id}`);
      const on = name === mode;
      button?.setAttribute("aria-pressed", on ? "true" : "false");
      button?.classList.toggle("is-on", on);
    }
    syncGizmo();
  }

  /**
   * Shows the gizmo on the last selection, and hides it while a brush, scatter, walk,
   * or a picked tile is active.
   *
   * Takes no parameters. Returns nothing. A picked tile has to be able to click
   * the build under the arrows. It attaches only when the piece changes, so a
   * drag already underway is left alone. Writes the gizmo attach, mode, and
   * snap.
   */
  function syncGizmo(): void {
    const index = primary();
    const mesh = index === null ? undefined : placedRoot.children[index];
    if (!mesh || brush || scatterOn() || stance === "walk" || armed) {
      gizmo.detach();
      gizmo.enabled = false;
      gizmoHost = null;
      return;
    }
    gizmo.enabled = true;
    gizmo.setMode(gizmoMode);
    gizmo.setTranslationSnap(gizmoMode === "translate" ? dragSnapStep(snapMode, shiftHeld) : null);
    gizmo.setRotationSnap(gizmoMode === "rotate" ? rotationStep() : null);
    if (gizmoHost !== mesh) {
      gizmo.attach(mesh);
      gizmoHost = mesh;
    }
  }

  /**
   * Writes the gizmo transform back onto every selected piece.
   *
   * Takes no parameters. Returns nothing. A move snaps X, Y, and Z to the
   * current snap size, and leaves a free position alone when snap is off. A
   * turn snaps to the current step, and scale stays in range. Marks the yard
   * changed.
   */
  function commitGizmo(): void {
    for (const index of selection) {
      const mesh = placedRoot.children[index];
      const piece = pieces[index];
      if (!mesh || !piece) {
        continue;
      }
      let x = mesh.position.x;
      let y = mesh.position.y;
      let z = mesh.position.z;
      if (gizmoMode === "translate") {
        const step = dragSnapStep(snapMode, shiftHeld);
        x = snapAxis(x, step);
        y = snapAxis(y, step);
        z = snapAxis(z, step);
      }
      pieces[index] = pieceFromTransform(
        piece,
        [x, y, z],
        [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
        [mesh.scale.x, mesh.scale.y, mesh.scale.z],
        {
          snap: false,
          rotationStep: gizmoMode === "rotate" ? rotationStep() : 0,
          dropY: null,
        },
      );
      applyTransform(index);
    }
    markDirty();
  }

  /**
   * Notes that the yard changed, so this frame can tell the page once.
   *
   * Takes no parameters. Returns nothing. Sets `dirty`.
   */
  function markDirty(): void {
    dirty = true;
  }

  /**
   * Saves the yard as it stands, before a change, and clears redo.
   *
   * Takes no parameters. Returns nothing. The yard is marked changed so the
   * page can autosave once the edit is in place. Writes `edits` and `dirty`.
   */
  function rememberNow(): void {
    edits = pushEdit(edits, { pieces, terrain, cabin: cabinShown });
    markDirty();
  }

  /**
   * Shows or hides the built cabin, then rebuilds the ground.
   *
   * `shown` is whether the cabin should appear. Returns nothing. An unedited
   * yard uses the cabin's own ground while the cabin is showing. Writes
   * `cabinShown`, the cabin meshes, and the terrain mesh.
   */
  function showCabin(shown: boolean): void {
    cabinShown = shown;
    showBuiltCabin(scene, shown);
    syncTerrain();
  }

  /**
   * Replaces the pieces, ground, and cabin with a saved yard, and clears the selection.
   *
   * `snapshot` is the yard to show. Returns nothing. Rebuilds meshes, cabin,
   * water slider, and gizmo.
   */
  function applySnapshot(snapshot: YardSnapshot): void {
    terrain = cloneTerrain(snapshot.terrain);
    selection = [];
    cabinSelected = false;
    clearCabinMarker();
    clearPlaced();
    for (const piece of snapshot.pieces) {
      addPlaced(piece);
    }
    showCabin(snapshot.cabin !== false);
    showWaterLevel();
    syncGizmo();
  }

  /**
   * Copies the water level into the slider.
   *
   * Takes no parameters. Returns nothing. The slider is left alone while the
   * visitor is dragging it, so the drag is not overwritten. Writes the input
   * value when it is not focused.
   */
  function showWaterLevel(): void {
    const input = document.querySelector<HTMLInputElement>("#builder-water-level");
    if (!input || document.activeElement === input) {
      return;
    }
    input.value = String(terrain.waterLevel);
  }

  /**
   * Grid snap is on unless the cycle is on off.
   *
   * Takes no parameters. Returns true when the current snap mode has a step.
   * Does not change snap.
   */
  function gridSnapOn(): boolean {
    return snapStep(snapMode) !== null;
  }

  /**
   * Writes the current snap size onto the snap button, so the tray shows which step
   * is in use.
   *
   * Takes no parameters. Returns nothing. The move arrows pick up that step the
   * next time they sync. Writes the snap button and, while moving, the gizmo
   * snap.
   */
  function paintSnap(): void {
    const button = document.querySelector<HTMLButtonElement>("#builder-snap");
    const on = gridSnapOn();
    button?.setAttribute("aria-pressed", on ? "true" : "false");
    button?.classList.toggle("is-on", on);
    if (button) {
      button.textContent = snapLabel(snapMode);
    }
    if (gizmoMode === "translate") {
      gizmo.setTranslationSnap(dragSnapStep(snapMode, shiftHeld));
    }
  }

  /**
   * Points the move arrows at the snap that applies right now.
   *
   * Takes no parameters. Returns nothing. Shift makes that none, so a drag
   * already underway can leave the grid. Writes the gizmo translation snap
   * while moving.
   */
  function applyArrowSnap(): void {
    if (gizmoMode === "translate") {
      gizmo.setTranslationSnap(dragSnapStep(snapMode, shiftHeld));
    }
  }

  /**
   * Moves to the next snap size, shows it, and says which size is on.
   *
   * Takes no parameters. Returns nothing. Writes `snapMode`, the snap button,
   * and the note.
   */
  function cycleSnap(): void {
    snapMode = nextSnapMode(snapMode);
    paintSnap();
    note(snapLine(snapMode));
  }

  /**
   * Fifteen degrees when the fine turn button is pressed, and a quarter turn otherwise.
   *
   * Takes no parameters. Returns the step in radians. Reads the turn button.
   * Does not turn a piece.
   */
  function rotationStep(): number {
    return document.querySelector("#builder-turn-15")?.getAttribute("aria-pressed") === "true"
      ? Math.PI / 12
      : Math.PI / 2;
  }

  /**
   * Drops a piece onto the ground as it is sculpted right now.
   *
   * `piece` is the piece to seat. Returns a copy with y set to the terrain
   * height under it. Does not change the live yard.
   */
  function seat(piece: PlacedPiece): PlacedPiece {
    return seatPiece(piece, terrain);
  }

  /**
   * Rebuilds the editable ground mesh after a sculpt or a cabin change.
   *
   * Takes no parameters. Returns nothing. An unedited yard with the cabin
   * showing keeps the cabin's own ground and draws no extra mesh. Replaces
   * `terrainMesh` in the scene.
   */
  function syncTerrain(): void {
    if (terrainMesh) {
      disposeObject(terrainMesh);
      scene.remove(terrainMesh);
      terrainMesh = null;
    }
    if (!terrainEdited(terrain) && cabinShown) {
      return;
    }
    terrainMesh = makeTerrainMesh(terrain);
    scene.add(terrainMesh);
  }

  /**
   * Aims the raycaster through the pointer.
   *
   * `clientX` and `clientY` are the pointer. Returns false when the canvas has
   * no size yet. Writes `ndc` and the raycaster.
   */
  function aim(clientX: number, clientY: number): boolean {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) {
      return false;
    }
    // Canvas pixels become clip space: x from -1 to 1, y flipped so up is positive.
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    return true;
  }

  /**
   * The ground point under the pointer.
   *
   * `clientX` and `clientY` are the pointer. Returns the hit, or null when the
   * canvas has no size or the ray misses. The sculpted mesh wins when the ray
   * hits it; otherwise the flat yard plane is used. Aims the raycaster.
   */
  function pointerGround(clientX: number, clientY: number): { x: number; z: number } | null {
    if (!aim(clientX, clientY)) {
      return null;
    }
    if (terrainMesh) {
      const hits = raycaster.intersectObject(terrainMesh, true);
      if (hits[0]) {
        return { x: hits[0].point.x, z: hits[0].point.z };
      }
    }
    return groundHit(raycaster.ray.origin, raycaster.ray.direction);
  }

  let strokeOpen = false;
  let lastStamp: { x: number; z: number } | null = null;
  let strokeFlatten: number | null = null;

  /**
   * Reads the brush size and strength.
   *
   * Takes no parameters. Returns the radius and strength. A missing or
   * non-positive value falls back to a radius of 2 and a strength of 0.2. Reads
   * the sliders. Does not sculpt.
   */
  function brushSettings(): { radius: number; strength: number } {
    const size = Number(document.querySelector<HTMLInputElement>("#builder-size")?.value);
    const power = Number(document.querySelector<HTMLInputElement>("#builder-strength")?.value);
    return {
      radius: Number.isFinite(size) && size > 0 ? size : 2,
      strength: Number.isFinite(power) && power > 0 ? power : 0.2,
    };
  }

  /**
   * Paints the armed brush under the pointer.
   *
   * `clientX` and `clientY` are the pointer. Returns nothing. The first stamp
   * of a stroke is the undo point, a flatten stroke keeps the height it started
   * on, and stamps that barely move are skipped. Writes terrain, the mesh, and
   * the stroke counters.
   */
  function stamp(clientX: number, clientY: number): void {
    if (!brush) {
      return;
    }
    const hit = pointerGround(clientX, clientY);
    if (!hit) {
      return;
    }
    if (lastStamp && Math.hypot(hit.x - lastStamp.x, hit.z - lastStamp.z) < 0.3) {
      return;
    }
    if (!strokeOpen) {
      rememberNow();
      strokeOpen = true;
      strokeFlatten = brush === "flatten" ? heightAt(terrain, hit.x, hit.z) : null;
    }
    lastStamp = { x: hit.x, z: hit.z };
    const { radius, strength } = brushSettings();
    terrain = applyBrush(
      terrain,
      brush,
      hit.x,
      hit.z,
      radius,
      strength,
      strokeFlatten ?? undefined,
    );
    syncTerrain();
    markDirty();
    brushed += 1;
  }

  /**
   * Turns every selected piece by the current step.
   *
   * Takes no parameters. Returns nothing. Nothing selected says so. Records
   * undo, writes the pieces and meshes, and notes the turn.
   */
  function turnSelected(): void {
    if (selection.length === 0) {
      note(turnedLine(0, 0));
      return;
    }
    rememberNow();
    for (const index of selection) {
      const piece = pieces[index];
      if (!piece) {
        continue;
      }
      pieces[index] = turnPiece(piece, rotationStep());
      applyTransform(index);
    }
    const degrees = Math.round((rotationStep() * 180) / Math.PI);
    note(turnedLine(selection.length, degrees));
  }

  /**
   * Removes the selected pieces from the highest index downward, so each index still
   * points at the piece that was chosen.
   *
   * Takes no parameters. Returns nothing. Nothing selected says so. Records
   * undo, disposes the meshes, and clears the selection.
   */
  function deleteSelected(): void {
    if (selection.length === 0) {
      note(removedLine(0));
      return;
    }
    const removed = selection.length;
    rememberNow();
    gizmo.detach();
    gizmoHost = null;
    for (const index of [...selection].sort((a, b) => b - a)) {
      const child = placedRoot.children[index] as Group | undefined;
      if (!child) {
        continue;
      }
      child.getObjectByName("builder-selected")?.removeFromParent();
      disposeObject(child);
      placedRoot.remove(child);
      pieces.splice(index, 1);
    }
    selection = [];
    syncGizmo();
    note(removedLine(removed));
  }

  let clipboard: PlacedPiece[] = [];

  /**
   * Stores the selected pieces so a later paste can put them down.
   *
   * Takes no parameters. Returns nothing. An empty selection says so and leaves
   * the clipboard as it was. Writes `clipboard` and the note.
   */
  function copySelected(): void {
    const copies = copiedPieces(pieces, selection);
    if (copies.length === 0) {
      note(copiedLine(0));
      return;
    }
    clipboard = copies;
    note(copiedLine(copies.length));
  }

  /**
   * Pastes the copied pieces one duplicate step aside, at the same height, selects
   * those copies, and records a single undo step.
   *
   * Takes no parameters. Returns nothing. An empty clipboard says so. A second
   * table or fireplace is refused, and the yard stops at four hundred pieces.
   * Adds the copies and selects them.
   */
  function pasteClipboard(): void {
    if (clipboard.length === 0) {
      note(pastedLine(0));
      return;
    }
    const room = 400 - pieces.length;
    const pasted = pastePieces(clipboard, duplicateStep(gridSnapOn()));
    const copies = acceptPieces(pieces, pasted).slice(0, room);
    sayRefusedCopies(pasted, copies);
    if (copies.length === 0) {
      return;
    }
    rememberNow();
    const start = pieces.length;
    for (const copy of copies) {
      addPlaced(copy);
    }
    selection = copies.map((_, offset) => start + offset);
    cabinSelected = false;
    clearCabinMarker();
    document.querySelector("#builder-remove-cabin")?.classList.remove("is-on");
    showMarker();
    note(pastedLine(copies.length));
  }

  /**
   * Copies the selection one grid step over at the same height, stopping at four
   * hundred pieces in the yard, and selects the copies.
   *
   * Takes no parameters. Returns nothing. An empty selection says so. A second
   * table or fireplace is refused. Records undo and adds the copies.
   */
  function duplicateSelected(): void {
    const room = 400 - pieces.length;
    const copied = duplicatePieces(pieces, selection, duplicateStep(gridSnapOn()));
    const copies = acceptPieces(pieces, copied).slice(0, room);
    sayRefusedCopies(copied, copies);
    if (copies.length === 0) {
      if (copied.length === 0) {
        note(duplicatedLine(0));
      }
      return;
    }
    rememberNow();
    const start = pieces.length;
    for (const copy of copies) {
      addPlaced(copy);
    }
    selection = copies.map((_, offset) => start + offset);
    showMarker();
    note(duplicatedLine(copies.length));
  }

  /**
   * True while the scatter button is pressed, which is when a drag plants copies instead
   * of moving the camera.
   *
   * Takes no parameters. Returns whether scatter is armed. Reads the scatter
   * button. Does not plant a piece.
   */
  function scatterOn(): boolean {
    return document.querySelector("#builder-scatter")?.getAttribute("aria-pressed") === "true";
  }

  let scatterSalt = 1;

  /**
   * Drops one scattered copy of the armed piece, until the yard holds four hundred.
   *
   * `clientX` and `clientY` are the pointer. Returns nothing. Stamps that land
   * too close to each other or to a piece already there are skipped, and the
   * first stamp of a stroke is the undo point. Adds a seated piece and selects
   * it.
   */
  function scatterAt(clientX: number, clientY: number): void {
    if (!armed || pieces.length >= 400) {
      return;
    }
    if (!canAddPiece(armed, pieces)) {
      sayAlreadyPlaced(armed);
      return;
    }
    const hit = pointerGround(clientX, clientY);
    if (!hit) {
      return;
    }
    const spacing = Math.max(0.8, brushSettings().radius);
    if (lastStamp && Math.hypot(hit.x - lastStamp.x, hit.z - lastStamp.z) < spacing) {
      return;
    }
    const sample = scatterSample(scatterSalt, hit.x, hit.z, spacing);
    scatterSalt += 1;
    const step = snapStep(snapMode);
    const point = {
      x: snapAxis(sample.x, step),
      z: snapAxis(sample.z, step),
    };
    const occupied = pieces.map((piece) => ({ x: piece.position[0], z: piece.position[2] }));
    if (!farEnough(point.x, point.z, occupied, spacing)) {
      return;
    }
    if (!strokeOpen) {
      rememberNow();
      strokeOpen = true;
    }
    lastStamp = { x: hit.x, z: hit.z };
    addPlaced(
      seat({
        type: armed,
        position: [point.x, 0, point.z],
        rotation: [0, sample.yaw, 0],
        scale: [sample.scale, sample.scale, sample.scale],
      }),
    );
    scattered += 1;
    selection = [pieces.length - 1];
    showMarker();
    markDirty();
  }

  /**
   * Restores the previous yard when there is one to restore.
   *
   * Takes no parameters. Returns nothing. Writes `edits`, applies the snapshot
   * when one is waiting, and notes whether undo ran.
   */
  function undoYardEdit(): void {
    const restored = undoYard(edits, { pieces, terrain, cabin: cabinShown });
    edits = restored.stack;
    if (restored.snapshot) {
      applySnapshot(restored.snapshot);
    }
    note(historyLine("undo", restored.snapshot !== null));
  }

  /**
   * Restores the yard that was just undone, when one is waiting.
   *
   * Takes no parameters. Returns nothing. Writes `edits`, applies the snapshot
   * when one is waiting, and notes whether redo ran.
   */
  function redoYardEdit(): void {
    const restored = redoEdit(edits, { pieces, terrain, cabin: cabinShown });
    edits = restored.stack;
    if (restored.snapshot) {
      applySnapshot(restored.snapshot);
    }
    note(historyLine("redo", restored.snapshot !== null));
  }

  /**
   * Removes the ring that marks the built cabin as selected.
   *
   * Takes no parameters. Returns nothing. Removes the named ring from the
   * scene when it is there.
   */
  function clearCabinMarker(): void {
    scene.getObjectByName("builder-cabin-selected")?.removeFromParent();
  }

  /**
   * Draws a ring on the cabin and highlights the button that removes it.
   *
   * Takes no parameters. Returns nothing. A missing cabin body leaves the
   * scene as it was. Adds the ring and paints the remove button.
   */
  function showCabinMarker(): void {
    clearCabinMarker();
    const body = scene.getObjectByName("cabin-body");
    if (!body) {
      return;
    }
    const ring = new Mesh(new RingGeometry(1.6, 2.15, 4), markerMaterial);
    ring.name = "builder-cabin-selected";
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.2, 7.2);
    body.add(ring);
    document.querySelector("#builder-remove-cabin")?.classList.add("is-on");
  }

  /**
   * True when the pointer is over the built cabin.
   *
   * `clientX` and `clientY` are the pointer. Returns false when the cabin is
   * hidden, the canvas has no size, or the ray misses. A hidden cabin cannot
   * be picked. Aims the raycaster.
   */
  function cabinUnderPointer(clientX: number, clientY: number): boolean {
    if (!cabinShown || !aim(clientX, clientY)) {
      return false;
    }
    const body = scene.getObjectByName("cabin-body");
    if (!body) {
      return false;
    }
    return raycaster.intersectObject(body, true).length > 0;
  }

  /**
   * Hides the built cabin and records that, so undo can bring it back and a save keeps
   * it gone.
   *
   * Takes no parameters. Returns false when the cabin is already hidden.
   * Records undo, clears selection, hides the cabin, and notes the change.
   */
  function removeBuiltCabin(): boolean {
    if (!cabinShown) {
      return false;
    }
    rememberNow();
    const next = hideBuiltCabin({ pieces, terrain, cabin: cabinShown });
    cabinSelected = false;
    clearCabinMarker();
    document.querySelector("#builder-remove-cabin")?.classList.remove("is-on");
    selection = [];
    showMarker();
    showCabin(next.cabin === true);
    markDirty();
    note("The cabin is gone. Undo brings it back. Save keeps that.");
    return true;
  }

  /**
   * Shows the built cabin again and records that, so a save keeps it.
   *
   * Takes no parameters. Returns false when it is already showing. Records
   * undo, shows the cabin, and notes the change.
   */
  function restoreBuilt(): boolean {
    if (cabinShown) {
      return false;
    }
    rememberNow();
    const next = restoreBuiltCabin({ pieces, terrain, cabin: cabinShown });
    cabinSelected = false;
    clearCabinMarker();
    showCabin(next.cabin !== false);
    markDirty();
    note("The cabin is back. Save keeps that.");
    return true;
  }

  /**
   * The placed build under the pointer, with the hit point and that build's top, so a
   * new piece can rest on it.
   *
   * `clientX` and `clientY` are the pointer. Returns the hit and top, or null
   * when the ray misses every placed piece. A miss is empty ground. Aims the
   * raycaster.
   */
  function supportUnderPointer(clientX: number, clientY: number): { x: number; z: number; top: number } | null {
    if (!aim(clientX, clientY)) {
      return null;
    }
    const hits = raycaster.intersectObjects(placedRoot.children, true);
    for (const hit of hits) {
      let node: Object3D | null = hit.object;
      // Walk up to the placed root child, so a hit on a child mesh still names the piece.
      while (node && node.parent !== placedRoot) {
        node = node.parent;
      }
      if (!node) {
        continue;
      }
      return { x: hit.point.x, z: hit.point.z, top: pieceTop(node) };
    }
    return null;
  }

  /**
   * The world height of a placed build's top.
   *
   * `root` is the placed piece mesh. Returns the highest world y of its meshes,
   * or the root's y when none are found. The selection ring is left out, so a
   * stacked piece sits on the build and not on the ring. Updates world
   * matrices.
   */
  function pieceTop(root: Object3D): number {
    root.updateWorldMatrix(true, true);
    const box = new Box3();
    let found = false;
    root.traverse((node) => {
      if (node.name === "builder-selected") {
        return;
      }
      const mesh = node as Mesh;
      if (!mesh.isMesh || !mesh.geometry) {
        return;
      }
      if (!mesh.geometry.boundingBox) {
        mesh.geometry.computeBoundingBox();
      }
      const local = mesh.geometry.boundingBox;
      if (!local) {
        return;
      }
      const world = local.clone().applyMatrix4(mesh.matrixWorld);
      if (!found) {
        box.copy(world);
        found = true;
      } else {
        box.union(world);
      }
    });
    return found ? box.max.y : root.position.y;
  }

  /**
   * The index of the placed piece under the pointer, or -1 when the pointer misses every
   * piece.
   *
   * `clientX` and `clientY` are the pointer. Returns the index in
   * `placedRoot`, or -1. Aims the raycaster.
   */
  function pieceUnderPointer(clientX: number, clientY: number): number {
    if (!aim(clientX, clientY)) {
      return -1;
    }
    const hits = raycaster.intersectObjects(placedRoot.children, true);
    for (const hit of hits) {
      let node: Object3D | null = hit.object;
      while (node && node.parent !== placedRoot) {
        node = node.parent;
      }
      if (node) {
        return placedRoot.children.indexOf(node);
      }
    }
    return -1;
  }

  /**
   * Paints the picked tile.
   *
   * Takes no parameters. Returns nothing. The highlight stays until the pick
   * is used or cleared, so the next ground click is the one that places.
   * Writes the armed class and pressed state on the tray buttons.
   */
  function paintPickedTile(): void {
    for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>("#builder-pieces button"))) {
      const picked = armed !== null && button.dataset.piece === armed;
      button.classList.toggle("is-armed", picked);
      button.setAttribute("aria-pressed", picked ? "true" : "false");
    }
  }

  /**
   * Clears the picked tile and its highlight without placing a piece.
   *
   * Takes no parameters. Returns nothing. Writes `armed` and the tray
   * highlight.
   */
  function clearPick(): void {
    armed = null;
    paintPickedTile();
  }

  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("#builder-pieces button"));
  for (const button of buttons) {
    const id = button.dataset.piece ?? "";
    button.draggable = true;
    button.addEventListener("click", () => {
      button.classList.add("is-pressed");
      window.setTimeout(() => {
        button.classList.remove("is-pressed");
      }, 140);
      armed = isPieceId(id) ? nextPickedTile(armed, id) : null;
      brush = null;
      paintPickedTile();
      note(pickLine(armed ? pieceLabel(armed) : null));
      for (const other of Array.from(document.querySelectorAll("#builder-ground button"))) {
        other.classList.remove("is-armed");
      }
      syncGizmo();
    });
    button.addEventListener("dragstart", (event: DragEvent) => {
      if (!isPieceId(id) || !event.dataTransfer) {
        return;
      }
      event.dataTransfer.setData("text/plain", id);
      event.dataTransfer.effectAllowed = "copy";
    });
  }
  const groundButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("#builder-ground button"));
  for (const button of groundButtons) {
    const id = button.dataset.brush ?? "";
    button.addEventListener("click", () => {
      brush = brush === id ? null : isBrush(id) ? id : null;
      clearPick();
      for (const other of groundButtons) {
        other.classList.toggle("is-armed", other === button && brush !== null);
      }
      syncGizmo();
      const label = GROUND_TOOLS.find((item) => item.id === brush)?.label ?? null;
      note(groundToolLine(label));
    });
  }
  document.querySelector("#builder-snap")?.addEventListener("click", () => {
    cycleSnap();
  });
  paintSnap();
  for (const [id, mode] of [
    ["builder-move", "translate"],
    ["builder-rotate", "rotate"],
    ["builder-scale", "scale"],
  ] as const) {
    document.querySelector(`#${id}`)?.addEventListener("click", () => {
      setGizmoMode(mode);
    });
  }
  gizmo.addEventListener("mouseDown", () => {
    rememberNow();
    dragPoses = selection.flatMap((index) => {
      const piece = pieces[index];
      if (!piece) {
        return [];
      }
      return [{
        index,
        position: [piece.position[0], piece.position[1], piece.position[2]] as [number, number, number],
        rotationY: piece.rotation[1],
        scale: [piece.scale[0], piece.scale[1], piece.scale[2]] as [number, number, number],
      }];
    });
  });
  gizmo.addEventListener("objectChange", () => {
    const index = primary();
    if (index === null || dragPoses.length < 2) {
      return;
    }
    const mesh = placedRoot.children[index];
    const origin = dragPoses.find((pose) => pose.index === index);
    if (!mesh || !origin) {
      return;
    }
    // The gizmo moves the last piece. The others follow the same delta from their start pose.
    const dx = mesh.position.x - origin.position[0];
    const dy = mesh.position.y - origin.position[1];
    const dz = mesh.position.z - origin.position[2];
    const yaw = mesh.rotation.y - origin.rotationY;
    const sx = origin.scale[0] === 0 ? 1 : mesh.scale.x / origin.scale[0];
    const sy = origin.scale[1] === 0 ? 1 : mesh.scale.y / origin.scale[1];
    const sz = origin.scale[2] === 0 ? 1 : mesh.scale.z / origin.scale[2];
    for (const pose of dragPoses) {
      if (pose.index === index) {
        continue;
      }
      const other = placedRoot.children[pose.index];
      if (!other) {
        continue;
      }
      other.position.set(pose.position[0] + dx, pose.position[1] + dy, pose.position[2] + dz);
      other.rotation.y = pose.rotationY + yaw;
      other.scale.set(pose.scale[0] * sx, pose.scale[1] * sy, pose.scale[2] * sz);
    }
  });
  gizmo.addEventListener("mouseUp", () => {
    commitGizmo();
  });
  document.querySelector("#builder-scatter")?.addEventListener("click", () => {
    syncGizmo();
  });
  document.querySelector("#builder-walk")?.addEventListener("click", () => {
    setStance(stance === "build" ? "walk" : "build");
  });
  document.querySelector("#builder-fly")?.addEventListener("click", () => {
    setFlying(!flying);
  });
  document.querySelector("#builder-focus")?.addEventListener("click", () => {
    focusSelected();
  });
  document.querySelector("#builder-keys-open")?.addEventListener("click", () => {
    toggleKeys(true, true);
  });
  document.querySelector("#builder-keys-toggle")?.addEventListener("click", () => {
    toggleKeys(undefined, true);
  });
  const waterLevel = document.querySelector<HTMLInputElement>("#builder-water-level");
  waterLevel?.addEventListener("pointerdown", () => {
    rememberNow();
  });
  waterLevel?.addEventListener("input", () => {
    const level = Number(waterLevel.value);
    if (!Number.isFinite(level)) {
      return;
    }
    terrain = setWaterLevel(terrain, level);
    syncTerrain();
    markDirty();
  });
  canvas.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  canvas.addEventListener("drop", (event) => {
    event.preventDefault();
    brush = null;
    for (const other of groundButtons) {
      other.classList.remove("is-armed");
    }
    tryPlace(event.clientX, event.clientY, event.dataTransfer?.getData("text/plain") ?? "");
  });

  let brushing = false;
  let scattering = false;
  let scattered = 0;
  let brushed = 0;
  let canPan = false;
  let gesture: "none" | "orbit" | "pan" | "click" = "none";
  let lastX = 0;
  let lastY = 0;
  let moved = 0;
  canvas.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (stance === "walk" && event.button === 0) {
      event.preventDefault();
      gesture = "orbit";
      moved = 0;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button === 2 || event.button === 1) {
      event.preventDefault();
      gesture = event.button === 2 ? "orbit" : "pan";
      moved = 0;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button !== 0) {
      return;
    }
    if (gizmo.dragging || pointerHitsGizmo(event.clientX, event.clientY)) {
      return;
    }
    if (brush) {
      brushing = true;
      strokeOpen = false;
      lastStamp = null;
      canvas.setPointerCapture(event.pointerId);
      stamp(event.clientX, event.clientY);
      return;
    }
    if (scatterOn() && armed) {
      scattering = true;
      strokeOpen = false;
      lastStamp = null;
      canvas.setPointerCapture(event.pointerId);
      scatterAt(event.clientX, event.clientY);
      return;
    }
    gesture = "click";
    canPan = !armed && pieceUnderPointer(event.clientX, event.clientY) < 0;
    moved = 0;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  /**
   * True when the pointer is on the move gizmo, so that press is not treated as a click
   * on the yard.
   *
   * `clientX` and `clientY` are the pointer. Returns whether a gizmo handle was
   * hit. A missing gizmo host or a canvas with no size returns false. Aims the
   * raycaster.
   */
  function pointerHitsGizmo(clientX: number, clientY: number): boolean {
    if (!gizmoHost || !aim(clientX, clientY)) {
      return false;
    }
    const hits = raycaster.intersectObject(gizmo.getHelper(), true);
    return hitsGizmoHandle(hits.map((hit) => {
      const object = hit.object as { tag?: string; type?: string };
      return { tag: object.tag, type: object.type };
    }));
  }

  canvas.addEventListener("pointermove", (event) => {
    if (gizmo.dragging) {
      return;
    }
    if (brushing) {
      stamp(event.clientX, event.clientY);
      return;
    }
    if (scattering) {
      scatterAt(event.clientX, event.clientY);
      return;
    }
    if (gesture === "none") {
      return;
    }
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    moved += Math.abs(dx) + Math.abs(dy);
    lastX = event.clientX;
    lastY = event.clientY;
    if (gesture === "click" && canPan && moved >= 6) {
      gesture = "pan";
    }
    if (gesture === "orbit") {
      look = null;
      setView(stance === "walk" || flying ? lookFromDrag(state, dx, dy) : orbitFromDrag(state, dx, dy));
    } else if (gesture === "pan") {
      look = null;
      setView(panFromDrag(state, dx, dy));
    } else {
      return;
    }
  });
  /**
   * Finishes a pointer gesture.
   *
   * `event` is the pointer-up. Returns nothing. A short click places one picked
   * piece, selects a build, or clears the selection. A scatter stroke says how
   * many pieces landed. A ground stroke names the tool, or says the ground
   * stayed when the pointer missed. Clears the stroke flags.
   */
  const endDrag = (event: PointerEvent): void => {
    if (gizmo.dragging) {
      return;
    }
    if (brushing || scattering) {
      const planted = scattered;
      const painted = brushed;
      const tool = GROUND_TOOLS.find((item) => item.id === brush)?.label ?? "The brush";
      const wasScatter = scattering;
      const wasBrush = brushing;
      brushing = false;
      scattering = false;
      scattered = 0;
      brushed = 0;
      strokeOpen = false;
      lastStamp = null;
      strokeFlatten = null;
      if (wasScatter) {
        note(scatteredLine(planted));
      } else if (wasBrush) {
        note(brushedLine(tool, painted));
      }
      return;
    }
    const wasClick = gesture === "click" && moved < 6;
    gesture = "none";
    canPan = false;
    if (!wasClick) {
      return;
    }
    const picked = pieceUnderPointer(event.clientX, event.clientY);
    const action = builderClickAction(armed !== null, picked, cabinUnderPointer(event.clientX, event.clientY));
    if (action === "place") {
      if (armed && tryPlace(event.clientX, event.clientY, armed)) {
        clearPick();
        syncGizmo();
      }
      return;
    }
    if (action === "select-piece") {
      cabinSelected = false;
      clearCabinMarker();
      document.querySelector("#builder-remove-cabin")?.classList.remove("is-on");
      selection = event.shiftKey ? toggleSelection(selection, picked) : [picked];
      showMarker();
      const only = selection.length === 1 ? pieces[selection[0] ?? -1] : undefined;
      note(selectedLine(selection.length, only ? pieceLabel(only.type) : null));
      return;
    }
    if (action === "select-cabin") {
      selection = [];
      showMarker();
      cabinSelected = true;
      showCabinMarker();
      note("Cabin selected. Delete removes it.");
      return;
    }
    cabinSelected = false;
    clearCabinMarker();
    document.querySelector("#builder-remove-cabin")?.classList.remove("is-on");
    selection = [];
    showMarker();
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", () => {
    brushing = false;
    scattering = false;
    gesture = "none";
    canPan = false;
    strokeOpen = false;
    lastStamp = null;
    strokeFlatten = null;
  });
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    look = null;
    const hit = pointerGround(event.clientX, event.clientY);
    const aim = hit
      ? { x: hit.x, y: heightAt(terrain, hit.x, hit.z), z: hit.z }
      : null;
    setView(zoomToward(state, invertedWheelDelta(event.deltaY), aim));
  }, { passive: false });

  const clock = new Clock();
  /**
   * Moves the camera from the held keys, sways the pines, lifts the chimney smoke, and
   * draws.
   *
   * Takes no parameters. Returns nothing. Reduced motion holds the pines and
   * the water still. A changed yard notifies the page once, which is what
   * autosave listens for. Schedules the next frame.
   */
  function frame(): void {
    const dt = Math.min(0.05, clock.getDelta());
    const time = clock.elapsedTime;
    const stepping = keys.forward || keys.back || keys.left || keys.right || keys.up || keys.down;
    if (look && !stepping) {
      const raw = Math.min(1, (performance.now() - look.start) / LOOK_MS);
      const pose = blendFly(look.from, look.to, raw);
      if (raw >= 1) {
        look = null;
      }
      setView(pose);
    } else {
      if (stepping) {
        look = null;
      }
      const next = stance === "walk"
        ? walkOnGround(state, keys, WALK_SPEED * dt, heightAt(terrain, state.x, state.z))
        : flying
          ? flyFromKeys(state, keys, WALK_SPEED * dt)
          : moveFromKeys(state, keys, WALK_SPEED * dt);
      if (next !== state) {
        setView(next);
      }
    }
    if (!reduceMotion) {
      for (const crown of extras.pines) {
        const phase = Number(crown.userData.sway ?? 0);
        crown.rotation.z = Math.sin(time * 0.7 + phase * 6.2) * 0.03;
        crown.rotation.x = Math.sin(time * 0.45 + phase * 4.1) * 0.016;
      }
    }
    for (const puff of extras.smoke) {
      const i = Number(puff.userData.smokeIndex ?? 0);
      const rise = (time * 0.22 + i * 0.18) % 1;
      puff.position.y = 6.4 + rise * 1.35 + i * 0.08;
      puff.position.x = 0.15 + Math.sin(time * 0.7 + i) * 0.12;
      puff.position.z = ROOM.back - 0.25 - rise * 0.35;
      puff.scale.setScalar(0.7 + rise * 0.9 + i * 0.05);
      const mat = puff.material;
      if (mat instanceof MeshBasicMaterial) {
        mat.opacity = 0.38 * (1 - rise);
      }
    }
    if (terrainMesh) {
      tickWater(terrainMesh, reduceMotion ? 0 : time);
    }
    tickWarmGlow(placedRoot, time, reduceMotion);
    if (dirty) {
      dirty = false;
      changeListener?.();
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    /**
     * Copies of the placed pieces, so a caller encoding a save cannot change the live yard
     * by editing the arrays.
     *
     * Takes no parameters. Returns a new array of copied pieces. Does not
     * change the yard.
     */
    pieces() {
      return pieces.map((piece) => ({
        type: piece.type,
        position: [piece.position[0], piece.position[1], piece.position[2]],
        rotation: [piece.rotation[0], piece.rotation[1], piece.rotation[2]],
        scale: [piece.scale[0], piece.scale[1], piece.scale[2]],
      }));
    },
    /**
     * A copy of the ground, so a caller cannot sculpt the live terrain through the
     * returned value.
     *
     * Takes no parameters. Returns a cloned terrain. Does not change the yard.
     */
    terrain() {
      return cloneTerrain(terrain);
    },
    /**
     * Whether the built cabin is showing.
     *
     * Takes no parameters. Returns `cabinShown`. The layout saves this beside
     * the pieces and the ground. Does not change the yard.
     */
    cabin() {
      return cabinShown;
    },
    /**
     * Sets the single listener called after an edit.
     *
     * `listener` is the callback. Returns nothing. The page uses it to
     * autosave, and a later call replaces the earlier listener. Writes
     * `changeListener`.
     */
    onChange(listener) {
      changeListener = listener;
    },
    /**
     * Remembers the current yard, then replaces it.
     *
     * `next` is the yard to show. Leave the argument out to clear the pieces,
     * flatten the ground, and hide the cabin. Returns nothing. Records undo
     * and applies the snapshot.
     */
    blank(next) {
      rememberNow();
      applySnapshot(next ?? blankYard());
    },
    /**
     * Hides the built cabin.
     *
     * Takes no parameters. Returns false when it is already gone. Records undo
     * and hides the cabin.
     */
    removeCabin() {
      return removeBuiltCabin();
    },
    /**
     * Shows the built cabin.
     *
     * Takes no parameters. Returns false when it is already here. Records undo
     * and shows the cabin.
     */
    restoreCabin() {
      return restoreBuilt();
    },
    /**
     * Removes the pieces that match a clear choice and returns how many went.
     *
     * `choice` is the clear-menu id. Returns how many pieces were removed. When
     * none match, the yard and the undo stack are left alone. Otherwise records
     * undo and rebuilds the remaining pieces.
     */
    clearMatching(choice: string) {
      const kept = removeMatching(pieces, (piece) => matchesClear(piece.type, choice));
      const removed = pieces.length - kept.length;
      if (removed === 0) {
        return 0;
      }
      rememberNow();
      selection = [];
      clearPlaced();
      for (const piece of kept) {
        addPlaced(piece);
      }
      syncGizmo();
      markDirty();
      return removed;
    },
    /**
     * Replaces the pieces, ground, and cabin.
     *
     * `next` is the pieces to show, `keepHistory` is whether this load is an
     * undoable edit, `nextTerrain` is the ground or null to flatten, and
     * `nextCabin` is whether the cabin shows. A missing ground is flattened,
     * and the cabin shows unless the caller hides it. Undo is kept only when
     * asked, so the opening load starts fresh and does not count as an edit.
     * The opening load also aims the camera at a placed door when one is
     * there. Returns nothing.
     */
    load(next, keepHistory = false, nextTerrain = null, nextCabin = true) {
      if (keepHistory) {
        rememberNow();
      } else {
        edits = emptyStack();
      }
      terrain = nextTerrain ? cloneTerrain(nextTerrain) : blankTerrain();
      selection = [];
      cabinSelected = false;
      clearCabinMarker();
      clearPlaced();
      showWaterLevel();
      for (const piece of next) {
        addPlaced({
          type: piece.type,
          position: [piece.position[0], piece.position[1], piece.position[2]],
          rotation: [piece.rotation[0], piece.rotation[1], piece.rotation[2]],
          scale: [piece.scale[0], piece.scale[1], piece.scale[2]],
        });
      }
      showCabin(nextCabin);
      if (!keepHistory) {
        const door = findPlacedDoor(next);
        setView(
          door
            ? doorStartState(door.position, door.rotation[1], door.position[1])
            : BUILDER_START,
        );
      }
    },
  };
}
