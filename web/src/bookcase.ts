import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  Object3D,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  type Material,
  type Texture,
} from "three";
import {
  SHELF_BOARD_BOTTOM,
  SHELF_BOARD_H,
  SHELF_COLS,
  SHELF_DIVIDER_HALF,
  SHELF_ROWS,
  SHELF_TOP_BOARD,
  SHELF_Z0,
  SHELF_Z1,
  shelfBayRanges,
  shelfBoardY,
} from "./shelf-layout.ts";

/** Front face of the rack, in the case's local metres. Scrolls sit just behind it. */
export const SHELF_FRONT = -1.58;

/**
 * How far the room slides the rack along the wall. The stand and the floor shadow
 * use the same shift, so the case stays under the cross beam.
 */
export const SHELF_SHIFT_Z = -0.26;

const FURNITURE_TILE_W = 0.9;
const FURNITURE_TILE_H = 0.9;

/** The rack and the candle flames the room already flickers. */
export type CabinBookcase = {
  root: Group;
  flames: Mesh[];
};

/** Textures and metals the room already built. The builder omits them and gets flat timber. */
export type BookcaseFinish = {
  beam?: Texture;
  honey?: Texture;
  iron?: Material;
  wax?: Material;
  flame?: Material;
  atOrigin?: boolean;
};

/**
 * A flat Lambert material.
 *
 * `color` is the tint. `map` is an optional texture. `emissive` is an optional
 * glow, and defaults to black. Returns the material. The map is omitted when
 * there is none, so three.js does not warn and the tests can build the mesh
 * without a page. Does not add the material to a mesh.
 */
function flatLambert(color: number, map?: Texture, emissive?: number): MeshLambertMaterial {
  return new MeshLambertMaterial({
    color,
    ...(map ? { map } : {}),
    emissive: emissive ?? 0x000000,
    flatShading: true,
  });
}

/**
 * A nearest-filtered canvas.
 *
 * `width` and `height` are the canvas size in pixels. `paint` draws the tile.
 * Returns the texture. Tests have no document, so they get a one-pixel
 * stand-in and the boxes still have the right size. Creates a canvas when a
 * page is present.
 */
function paintedTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): Texture {
  if (typeof document === "undefined") {
    const data = new DataTexture(new Uint8Array([90, 70, 50, 255]), 1, 1);
    data.colorSpace = SRGBColorSpace;
    data.needsUpdate = true;
    data.wrapS = RepeatWrapping;
    data.wrapT = RepeatWrapping;
    return data;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    paint(ctx, width, height);
  }
  texture.needsUpdate = true;
  return texture;
}

/**
 * Scales a box's UVs to the furniture board size, so the case grain matches the
 * other timber in the room.
 *
 * `geometry` is the box. `w`, `h`, and `d` are its size. `tileW` and `tileH`
 * are the world size of one texture tile. Returns nothing. Writes the UV
 * attribute. Face order is +x, -x, +y, -y, +z, -z, so each face uses the two
 * spans that lie on it.
 */
function furnitureUvs(geometry: BoxGeometry, w: number, h: number, d: number, tileW: number, tileH: number): void {
  const uv = geometry.getAttribute("uv");
  const spans: Array<[number, number]> = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < 6; face += 1) {
    const [spanU, spanV] = spans[face] ?? [w, h];
    for (let i = face * 4; i < face * 4 + 4; i += 1) {
      uv.setXY(i, (uv.getX(i) * spanU) / tileW, (uv.getY(i) * spanV) / tileH);
    }
  }
  uv.needsUpdate = true;
}

/**
 * The old cabin bookshelf.
 *
 * `options` holds textures and metals the room already built. The builder
 * omits them and gets flat timber. `atOrigin` recentres the rack on the drop
 * point. Returns the rack group and the candle flames the room already
 * flickers. Local coordinates match the room's rack, so scrolls stay in the
 * same cubbies. Builds every mesh onto that group.
 */
export function makeBookcase(options: BookcaseFinish = {}): CabinBookcase {
  const shelf = new Group();
  const flames: Mesh[] = [];
  const beam = options.beam;
  const honey = options.honey;
  const iron = options.iron ?? flatLambert(0x2a2624);
  const wax = options.wax ?? flatLambert(0xb4a68a);
  const flame = options.flame ?? new MeshBasicMaterial({
    color: 0xffb060,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
  const SHELF_CLUTTER_SCALE = 1.0;
  const SHELF_CANDLE_LIGHT = 3.2;
  const SHELF_TINT = 0xb08c64;
  const SHELF_BACK_TINT = 0x5e5248;
  const SHELF_SIDE_TOP = SHELF_TOP_BOARD + 0.08;
    const shelfMat = flatLambert(SHELF_TINT, beam); // Beam grain, so the case is not the orange honey planks.
    const shelfBackMat = flatLambert(SHELF_BACK_TINT, beam);
    // Cubby interiors: a dark, joint-free long-grain board texture (no plank butt joints, so it does not read as floor)
    // on every face inside the rack, darker still on the back boards, plus soft occlusion gradients in each cubby.
    // Tuning: SHELF_INNER_TINT, SHELF_INNER_BACK_TINT, SHELF_AO (0 = off).
    const SHELF_INNER_TINT = 0x5a4a3e; // Dark wood on the inside faces of each cubby.
    const SHELF_INNER_BACK_TINT = 0x54381e; // Warm wood on the cubby backs, so the recesses are not black holes.
    const SHELF_AO = 0.85; // Deep occlusion in each cubby.
    const innerGrainTex = paintedTexture(32, 32, (ctx, w, h) => {
      ctx.fillStyle = "#7a5638";
      ctx.fillRect(0, 0, w, h);
      const streaks = ["#6a4a30", "#845e3e", "#5e4028", "#8a6444"];
      for (let k = 0; k < 26; k += 1) {
        ctx.fillStyle = streaks[k % streaks.length] ?? "#6a4a30";
        ctx.fillRect((k * 13) % w, (k * 7) % h, 6 + ((k * 5) % 12), 1);
      }
      ctx.fillStyle = "#4a3222";
      ctx.fillRect(0, 15, w, 1); // one faint board seam, along the grain only
    });
    innerGrainTex.wrapS = RepeatWrapping;
    innerGrainTex.wrapT = RepeatWrapping;
    innerGrainTex.needsUpdate = true;
    const shelfInnerMat = flatLambert(SHELF_INNER_TINT, innerGrainTex);
    const shelfInnerBackMat = flatLambert(SHELF_INNER_BACK_TINT, innerGrainTex);
    // Box face order: +x (room), -x, +y, -y, +z, -z.
    const boardFaces = [shelfMat, shelfInnerMat, shelfInnerMat, shelfInnerMat, shelfMat, shelfMat];
    const dividerFaces = [shelfMat, shelfInnerMat, shelfMat, shelfMat, shelfInnerMat, shelfInnerMat];
    /**
     * A box on the shelf group, from corner to corner in the rack's local coordinates.
     *
     * `x0` through `z1` are the box corners. `material` is one finish or a
     * six-face list, and defaults to the outer timber. Returns nothing. Adds
     * the mesh to the shelf group, centred on those corners.
     */
    function shelfBox(
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      z0: number,
      z1: number,
      material: Material | Material[] = shelfMat,
    ): void {
      const w = x1 - x0;
      const h = y1 - y0;
      const d = z1 - z0;
      const geometry = new BoxGeometry(w, h, d);
      furnitureUvs(geometry, w, h, d, FURNITURE_TILE_W, FURNITURE_TILE_H);
      const mesh = new Mesh(geometry, material);
      mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      shelf.add(mesh);
    }

    // Shallow scroll rack (local x: back panel -2.42..-2.34 on the wall, front at SHELF_FRONT): 40 cm deep cubbies, thin
    // boards and dividers, a stepped crown cornice and plinth, and iron straps across the side fronts.
    const SHELF_FRONT = -1.58; // a little deeper than -1.72 so each cubby has more room behind the rolls
    const back = -2.34;
    // The back panel sits on the wall. The sides run from just in front of
    // that panel out to SHELF_FRONT, with the inner faces using cubby wood.
    shelfBox(-2.42, back, 0, SHELF_SIDE_TOP, SHELF_Z0 - 0.04, SHELF_Z1 + 0.04, shelfInnerBackMat); // back panel
    shelfBox(-2.37, SHELF_FRONT, 0, SHELF_SIDE_TOP, SHELF_Z0 - 0.09, SHELF_Z0, [shelfMat, shelfMat, shelfMat, shelfMat, shelfInnerMat, shelfMat]); // sides
    shelfBox(-2.37, SHELF_FRONT, 0, SHELF_SIDE_TOP, SHELF_Z1, SHELF_Z1 + 0.09, [shelfMat, shelfMat, shelfMat, shelfMat, shelfMat, shelfInnerMat]);
    shelfBox(-2.36, SHELF_FRONT - 0.02, 0, 0.2, SHELF_Z0, SHELF_Z1, shelfBackMat); // plinth
    shelfBox(SHELF_FRONT - 0.04, SHELF_FRONT + 0.0, 0, 0.12, SHELF_Z0 - 0.11, SHELF_Z1 + 0.11); // kick board
    // Cubby grid: SHELF_ROWS rows between the bottom (y 0.26) and top (SHELF_TOP_BOARD) boards, SHELF_COLS columns across z.
    const shelfFloors: number[] = []; // top face of each cubby's floor board
    const SHELF_RAIL_DROP = 0.05;
    const SHELF_POST_OUT = 0.07; // How far the front posts and rails stand proud, so the empty rack reads as a heavy timber case.
    const shelfBays = shelfBayRanges(); // inner z range of each column
    for (let k = 0; k <= SHELF_ROWS; k += 1) {
      const y = shelfBoardY(k);
      // Each board is centred on shelfBoardY, so the cubby floor is the top
      // face and the cubby ceiling is the underside of the board above.
      shelfBox(back, SHELF_FRONT, y - SHELF_BOARD_H, y + SHELF_BOARD_H, SHELF_Z0, SHELF_Z1, boardFaces); // boards
      // Heavy face-frame rail, proud of the case and flush with the posts, so the empty rack reads as
      // a solid timber case instead of a lattice of lit board edges. Tuning: SHELF_RAIL_DROP (below the board).
      // The rail top sits 1 cm below the cubby floor, so drafts in the upper rows show fully from below.
      shelfBox(SHELF_FRONT - 0.012, SHELF_FRONT + SHELF_POST_OUT, y - SHELF_BOARD_H - SHELF_RAIL_DROP, y + SHELF_BOARD_H - 0.01, SHELF_Z0 - 0.02, SHELF_Z1 + 0.02); // face rail
      if (k < SHELF_ROWS) {
        shelfFloors.push(y + SHELF_BOARD_H);
      }
    }
    const colW = (SHELF_Z1 - SHELF_Z0) / SHELF_COLS;
    for (let j = 1; j < SHELF_COLS; j += 1) {
      const z0 = SHELF_Z0 + j * colW;
      // Dividers stop a hair short of the front, so the face posts cover the
      // joint instead of leaving a lit sliver of divider edge.
      shelfBox(back, SHELF_FRONT - 0.005, SHELF_BOARD_BOTTOM, SHELF_TOP_BOARD, z0 - SHELF_DIVIDER_HALF, z0 + SHELF_DIVIDER_HALF, dividerFaces);
    }
    // Heavy front posts standing SHELF_POST_OUT proud of the case, flush with the frieze: wide ones
    // on the side fronts and narrower ones on each divider front, so the rack reads as a heavy timber case.
    // Tuning: SHELF_POST_OUT (projection), SHELF_SIDE_POST_W / SHELF_MID_POST_W (widths along the wall).
    const SHELF_SIDE_POST_W = 0.22; // Width of the end posts along the wall.
    const SHELF_MID_POST_W = 0.14; // Width of the posts on the dividers.
    shelfBox(SHELF_FRONT - 0.01, SHELF_FRONT + SHELF_POST_OUT, 0.12, SHELF_SIDE_TOP, SHELF_Z0 - 0.1, SHELF_Z0 - 0.1 + SHELF_SIDE_POST_W);
    shelfBox(SHELF_FRONT - 0.01, SHELF_FRONT + SHELF_POST_OUT, 0.12, SHELF_SIDE_TOP, SHELF_Z1 + 0.1 - SHELF_SIDE_POST_W, SHELF_Z1 + 0.1);
    // Raised field panels on the two end posts (an upper and a lower field, lighter timber, proud of the post
    // face but under the iron straps), so the rack's ends read as panelled cabinetry. The ends' outer faces point at the
    // walls and never face the default camera, so the panels go on the post fronts. Tuning: SHELF_END_PANEL_TINT.
    const SHELF_END_PANEL_TINT = 0x8a6c50;
    const shelfEndPanelMat = flatLambert(SHELF_END_PANEL_TINT, honey);
    for (const [p0, p1] of [[SHELF_Z0 - 0.1, SHELF_Z0 - 0.1 + SHELF_SIDE_POST_W], [SHELF_Z1 + 0.1 - SHELF_SIDE_POST_W, SHELF_Z1 + 0.1]] as const) {
      for (const [y0, y1] of [[0.34, 1.32], [1.42, SHELF_SIDE_TOP - 0.2]] as const) {
        shelfBox(SHELF_FRONT + SHELF_POST_OUT, SHELF_FRONT + SHELF_POST_OUT + 0.008, y0, y1, p0 + 0.045, p1 - 0.045, shelfEndPanelMat);
      }
    }
    for (let j = 1; j < SHELF_COLS; j += 1) {
      const zc = SHELF_Z0 + j * colW;
      shelfBox(SHELF_FRONT - 0.01, SHELF_FRONT + SHELF_POST_OUT, 0.12, SHELF_SIDE_TOP, zc - SHELF_MID_POST_W / 2, zc + SHELF_MID_POST_W / 2);
    }
    // Soft occlusion per cubby: a gradient on the back boards (darkest under the shelf above) and on the floor (darkest at
    // the back), multiplied over the wood so the cubbies read as recesses rather than lit boxes.
    if (SHELF_AO > 0) {
      const aoBackTex = paintedTexture(4, 32, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "rgba(0,0,0,1)");
        g.addColorStop(0.55, "rgba(0,0,0,0.45)");
        g.addColorStop(1, "rgba(0,0,0,0.2)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
      const aoFloorTex = paintedTexture(32, 4, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, "rgba(0,0,0,0.9)");
        g.addColorStop(1, "rgba(0,0,0,0.4)"); // The front of each floor stays dim, so firelight does not turn it into a bright stripe.
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
      const aoBackMat = new MeshBasicMaterial({ map: aoBackTex, transparent: true, opacity: SHELF_AO, depthWrite: false });
      // A faint warm glow low in each cubby's back (firelight caught in the recess), so the empty rack reads
      // as warm wood rather than black holes. Additive, drawn over the occlusion. Tuning: SHELF_GLOW (0 = off).
      const SHELF_GLOW = 0.55; // Warmth of the firelight caught on the cubby backs.
      const glowTex = paintedTexture(16, 16, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, h, 0, 0); // even wash across the cubby: warm low, fading upward
        g.addColorStop(0, "rgba(255,150,70,1)");
        g.addColorStop(0.5, "rgba(255,130,60,0.45)");
        g.addColorStop(1, "rgba(255,120,50,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
      const glowMat = new MeshBasicMaterial({ map: glowTex, transparent: true, opacity: SHELF_GLOW, depthWrite: false, blending: AdditiveBlending });
      const aoFloorMat = new MeshBasicMaterial({ map: aoFloorTex, transparent: true, opacity: SHELF_AO * 0.8, depthWrite: false });
      const rowH = (SHELF_TOP_BOARD - SHELF_BOARD_BOTTOM) / SHELF_ROWS;
      for (const floorY of shelfFloors) {
        const innerH = rowH - 2 * SHELF_BOARD_H;
        for (const [z0, z1] of shelfBays) {
          const aoBack = new Mesh(new PlaneGeometry(z1 - z0, innerH), aoBackMat);
          aoBack.rotation.y = Math.PI / 2; // faces +x (the room)
          // A millimetre in front of the back board, so the overlay does not
          // z-fight the wood.
          aoBack.position.set(back + 0.002, floorY + innerH / 2, (z0 + z1) / 2);
          shelf.add(aoBack);
          if (SHELF_GLOW > 0) {
            const glow = new Mesh(new PlaneGeometry(z1 - z0, innerH), glowMat);
            glow.rotation.y = Math.PI / 2;
            // The glow sits just in front of the occlusion, so the warm wash
            // draws over the darkened back.
            glow.position.set(back + 0.004, floorY + innerH / 2, (z0 + z1) / 2);
            shelf.add(glow);
          }
          const aoFloor = new Mesh(new PlaneGeometry(SHELF_FRONT - back, z1 - z0), aoFloorMat);
          aoFloor.rotation.x = -Math.PI / 2;
          aoFloor.position.set((back + SHELF_FRONT) / 2, floorY + 0.002, (z0 + z1) / 2);
          shelf.add(aoFloor);
        }
      }
    }
    // Stepped crown cornice, kept bold within the same height (it must stay under the wall plate and cross beam):
    // a frieze board, a deep cornice projecting SHELF_CROWN_OUT past the case with dentil blocks under its front edge,
    // and a capping board. Tuning: SHELF_CROWN_OUT, SHELF_DENTIL_PITCH.
    const SHELF_CROWN_OUT = 0.15;
    const SHELF_DENTIL_PITCH = 0.09;
    // A lighter crown (frieze and cornice) so the rack's top reads against the dark ceiling. Tuning: SHELF_CROWN_TINT.
    const SHELF_CROWN_TINT = 0xc8a070;
    const shelfCrownMat = flatLambert(SHELF_CROWN_TINT, beam);
    shelfBox(-2.42, SHELF_FRONT + Math.max(0.04, SHELF_POST_OUT), SHELF_SIDE_TOP, SHELF_SIDE_TOP + 0.06, SHELF_Z0 - 0.14, SHELF_Z1 + 0.14, shelfCrownMat); // Frieze, flush with the deeper posts.
    shelfBox(-2.42, SHELF_FRONT + SHELF_CROWN_OUT, SHELF_SIDE_TOP + 0.06, SHELF_SIDE_TOP + 0.11, SHELF_Z0 - 0.09 - SHELF_CROWN_OUT, SHELF_Z1 + 0.09 + SHELF_CROWN_OUT, shelfCrownMat); // cornice
    shelfBox(-2.42, SHELF_FRONT + SHELF_CROWN_OUT - 0.03, SHELF_SIDE_TOP + 0.11, SHELF_SIDE_TOP + 0.14, SHELF_Z0 - 0.06 - SHELF_CROWN_OUT, SHELF_Z1 + 0.06 + SHELF_CROWN_OUT, shelfBackMat); // cap
    for (let z = SHELF_Z0 - 0.08; z <= SHELF_Z1 + 0.08; z += SHELF_DENTIL_PITCH) {
      shelfBox(SHELF_FRONT + 0.04, SHELF_FRONT + 0.1, SHELF_SIDE_TOP + 0.025, SHELF_SIDE_TOP + 0.06, z - 0.022, z + 0.022, shelfBackMat); // dentil
    }
    // Edge highlights (pixel-art lit edges): thin pale-honey strips proud of the worn front edges (each board lip's top,
    // both side fronts, each crown step) so the dark rack's outline reads against the stone.
    // Tuning: SHELF_EDGE_TINT (texture multiplier), SHELF_EDGE_W (strip thickness).
    const SHELF_EDGE_TINT = 0xf4e0c8; // Pale honey for the lit edges of the rack.
    const SHELF_EDGE_W = 0.02; // Thickness of those lit edge strips.
    const shelfEdgeMat = flatLambert(SHELF_EDGE_TINT, honey);
    for (let k = 0; k <= SHELF_ROWS; k += 1) {
      const y = shelfBoardY(k);
      // The lip strip tops out inside the face rail (rail top is y + SHELF_BOARD_H - 0.01), so no lit sliver of
      // honey shows above each rail in the empty rack.
      shelfBox(SHELF_FRONT + 0.008, SHELF_FRONT + 0.016, y + SHELF_BOARD_H - 0.012 - SHELF_EDGE_W, y + SHELF_BOARD_H - 0.012, SHELF_Z0 - 0.02, SHELF_Z1 + 0.02, shelfEdgeMat);
    }
    // Subtle worn highlights along the top front edge of each face rail (a dimmer honey than the side edges),
    // so the empty rack's rows read as timber without the old bright lines. Tuning: SHELF_RAIL_EDGE_TINT.
    const SHELF_RAIL_EDGE_TINT = 0x9a7a5a;
    const shelfRailEdgeMat = flatLambert(SHELF_RAIL_EDGE_TINT, honey);
    for (let k = 0; k <= SHELF_ROWS; k += 1) {
      const top = shelfBoardY(k) + SHELF_BOARD_H - 0.01;
      shelfBox(SHELF_FRONT + SHELF_POST_OUT - 0.012, SHELF_FRONT + SHELF_POST_OUT + 0.003, top - 0.014, top + 0.002, SHELF_Z0 + 0.08, SHELF_Z1 - 0.08, shelfRailEdgeMat);
    }
    for (const [z0, z1] of [[SHELF_Z0 - 0.102, SHELF_Z0 - 0.102 + SHELF_EDGE_W], [SHELF_Z1 + 0.102 - SHELF_EDGE_W, SHELF_Z1 + 0.102]]) {
      shelfBox(SHELF_FRONT + SHELF_POST_OUT - 0.004, SHELF_FRONT + SHELF_POST_OUT + 0.004, 0.12, SHELF_SIDE_TOP, z0, z1, shelfEdgeMat);
    }
    for (const [front, y, z0, z1] of [
      [SHELF_FRONT + Math.max(0.04, SHELF_POST_OUT), SHELF_SIDE_TOP + 0.025, SHELF_Z0 - 0.14, SHELF_Z1 + 0.14],
      [SHELF_FRONT + SHELF_CROWN_OUT, SHELF_SIDE_TOP + 0.11, SHELF_Z0 - 0.09 - SHELF_CROWN_OUT, SHELF_Z1 + 0.09 + SHELF_CROWN_OUT],
    ]) {
      shelfBox(front - 0.004, front + 0.004, y - SHELF_EDGE_W, y + 0.002, z0, z1, shelfEdgeMat);
    }
    // Shelf-top clutter on the crown (top face y 2.47, local x -2.42..-1.87): a candle in an iron holder, a small
    // iron-banded chest, a drinking horn on a little rest and two leather books. Decorative only.
    {
      // The crown sits just under the wall plate, and the cross beam crosses above it,
      // so the clutter stands on the front strip of the crown and clear of the beam.
      const topY = SHELF_SIDE_TOP + 0.14;
      const midX = SHELF_FRONT - 0.08; // on the front strip of the (deeper) crown
      // Scaled up about its own base so it reads above the crown lip from the room.
      const clutter = new Group();
      clutter.scale.setScalar(SHELF_CLUTTER_SCALE);
      // Scale about the clutter's own base: the position undoes the scale so
      // the pieces still stand on the crown after the group is enlarged.
      clutter.position.set(midX * (1 - SHELF_CLUTTER_SCALE) + 0.05, topY * (1 - SHELF_CLUTTER_SCALE), 0);
      shelf.add(clutter);
      const holder = new Mesh(new CylinderGeometry(0.045, 0.055, 0.03, 8), iron);
      holder.position.set(midX + 0.06, topY + 0.015, -0.95);
      clutter.add(holder);
      const topCandle = new Mesh(new CylinderGeometry(0.024, 0.027, 0.16, 8), wax);
      topCandle.position.set(midX + 0.06, topY + 0.03 + 0.08, -0.95);
      clutter.add(topCandle);
      const topFlameGeometry = new PlaneGeometry(0.06, 0.09);
      // Lift the flame so its foot sits on the wick rather than through the
      // candle.
      topFlameGeometry.translate(0, 0.045, 0);
      const topFlame = new Mesh(topFlameGeometry, flame);
      topFlame.position.set(midX + 0.065, topY + 0.19, -0.95);
      topFlame.rotation.y = Math.PI / 2; // faces the room (+x in shelf space)
      clutter.add(topFlame);
      flames.push(topFlame);
      // A warm pool from this candle down the shelf face, so the drafts stay readable now the room fill is low.
      const shelfCandleLight = new PointLight(0xffb070, SHELF_CANDLE_LIGHT, 3.4, 1.3);
      // The light sits in front of the crown, into the room, so the wash
      // falls down the cubby fronts.
      shelfCandleLight.position.set(midX + 0.45, topY + 0.05, -0.75);
      clutter.add(shelfCandleLight);
      // chest
      const chestWood = flatLambert(0x7a5a44, honey);
      const chest = new Mesh(new BoxGeometry(0.22, 0.15, 0.32), chestWood);
      chest.position.set(midX, topY + 0.075, 0.05);
      clutter.add(chest);
      const lid = new Mesh(new CylinderGeometry(0.11, 0.11, 0.32, 8, 1, false, 0, Math.PI), chestWood);
      lid.rotation.x = Math.PI / 2;
      lid.rotation.z = Math.PI / 2;
      lid.scale.set(1, 1, 0.45);
      lid.position.set(midX, topY + 0.15, 0.05);
      clutter.add(lid);
      for (const dz of [-0.1, 0.1]) {
        const band = new Mesh(new BoxGeometry(0.228, 0.158, 0.02), iron);
        band.position.set(midX, topY + 0.075, 0.05 + dz);
        clutter.add(band);
      }
      const hasp = new Mesh(new BoxGeometry(0.01, 0.05, 0.035), iron);
      hasp.position.set(midX + 0.115, topY + 0.12, 0.05);
      clutter.add(hasp);
      // drinking horn: three tapering, bending segments with an iron rim, on a small wooden rest
      const hornMat = flatLambert(0xd8c6a0, undefined, 0x140e08);
      const hornTip = flatLambert(0x3a2a20);
      const rest = new Mesh(new BoxGeometry(0.08, 0.04, 0.2), flatLambert(0x5a4030, honey));
      rest.position.set(midX + 0.02, topY + 0.02, 0.55);
      clutter.add(rest);
      let joint = new Object3D();
      joint.position.set(midX + 0.02, topY + 0.085, 0.4);
      joint.rotation.x = Math.PI / 2 + 0.15; // lying along +z, mouth slightly raised
      clutter.add(joint);
      const radii = [0.045, 0.034, 0.022, 0.01];
      for (let i = 0; i < 3; i += 1) {
        const seg = new Mesh(new CylinderGeometry(radii[i] ?? 0.04, radii[i + 1] ?? 0.01, 0.1, 8), i === 2 ? hornTip : hornMat);
        seg.position.y = -0.05;
        joint.add(seg);
        const next = new Object3D();
        next.position.y = -0.1;
        next.rotation.x = -0.3; // curl upwards towards the tip
        joint.add(next);
        joint = next;
      }
      const rim = new Mesh(new TorusGeometry(0.045, 0.006, 4, 12), iron);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(midX + 0.02, topY + 0.085, 0.4);
      rim.rotation.set(0.15, 0, 0);
      clutter.add(rim);
      // two leather books, one lying flat, one leaning
      const leather = [flatLambert(0x5a2a1e), flatLambert(0x2e3a2a)];
      const bookA = new Mesh(new BoxGeometry(0.2, 0.04, 0.15), leather[0] ?? iron);
      bookA.position.set(midX, topY + 0.02, 1.05);
      bookA.rotation.y = 0.2;
      clutter.add(bookA);
      const bookB = new Mesh(new BoxGeometry(0.18, 0.04, 0.13), leather[1] ?? iron);
      bookB.position.set(midX + 0.01, topY + 0.06, 1.06);
      bookB.rotation.y = -0.15;
      clutter.add(bookB);
    }

    // Iron straps with rivets across the front of each side (Viking chest style).
    for (const zc of [-1.205, 1.305]) {
      for (const y of [0.42, 1.38, 2.34]) {
        shelfBox(SHELF_FRONT + SHELF_POST_OUT - 0.005, SHELF_FRONT + SHELF_POST_OUT + 0.012, y - 0.03, y + 0.03, zc - 0.07, zc + 0.07, iron); // Iron strap on the side posts.
        const rivet = new Mesh(new SphereGeometry(0.012, 5, 3), iron);
        rivet.position.set(SHELF_FRONT + SHELF_POST_OUT + 0.014, y, zc);
        shelf.add(rivet);
      }
    }

  if (options.atOrigin) {
    // A builder drop uses the group's origin, so the handmade wall offsets
    // are subtracted and the rack stands on the click.
    shelf.updateMatrixWorld(true);
    const box = new Box3().setFromObject(shelf);
    const cx = (box.min.x + box.max.x) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    for (const child of shelf.children) {
      child.position.x -= cx;
      child.position.z -= cz;
    }
  }
  return { root: shelf, flames };
}
