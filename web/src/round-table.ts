import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshLambertMaterial,
  NearestFilter,
  Object3D,
  RepeatWrapping,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  TorusGeometry,
  type Texture,
} from "three";
/** The cabin table's top, in metres. The scroll, mug, and raven sit on this height. */
export const ROUND_TABLE_TOP = 0.74;

/**
 * True when this page can paint a canvas texture.
 *
 * Takes no parameters. Returns true when a document exists. The unit tests
 * have no document, and the mesh shape does not need the painted overlays
 * there. Does not paint anything.
 */
function pageCanPaint(): boolean {
  return typeof document !== "undefined";
}

/**
 * A flat-shaded Lambert material.
 *
 * `color` is the tint. `map` is an optional texture. Returns the material.
 * The map is left off when there is none, so three.js does not warn, and so
 * the tests can build the mesh without a page. Does not add the material to
 * a mesh.
 */
function flatLambert(color: number, map?: Texture): MeshLambertMaterial {
  return new MeshLambertMaterial({
    color,
    ...(map ? { map } : {}),
    emissive: 0x000000,
    flatShading: true,
  });
}

/**
 * The plank images the cabin table uses.
 *
 * Takes no parameters. Returns the plank and board URLs, or null when there
 * is no document or either file is missing. They stay behind the document
 * check so the unit tests, which have no page, can still build the mesh
 * shape. Does not load the textures.
 */
function cabinTextures(): { planks: string; boards: string } | null {
  if (!pageCanPaint()) {
    return null;
  }
  const planks = import.meta.glob("../art/hall/honey-table-planks-b15-tile.png", {
    query: "?url",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  const boards = import.meta.glob("../art/hall/honey-boards-tile.png", {
    query: "?url",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  const plank = Object.values(planks)[0];
  const board = Object.values(boards)[0];
  if (!plank || !board) {
    return null;
  }
  return { planks: plank, boards: board };
}

/**
 * Loads a tiling texture the way the cabin furniture does, so the builder table
 * uses the same boards as the room.
 *
 * `url` is the image. Returns the texture, set to repeat with linear
 * filtering. Starts the load. Does not wait for the image to arrive.
 */
function tilingTexture(url: string): Texture {
  const texture = new TextureLoader().load(url);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

/**
 * A nearest-filtered canvas texture. The painter draws one tile.
 *
 * `width` and `height` are the canvas size in pixels. `paint` draws the tile.
 * Returns the texture. Throws when the canvas has no 2d context. Creates a
 * canvas, so this runs only when a page can paint.
 */
function pixelTile(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Missing canvas.");
  }
  ctx.imageSmoothingEnabled = false;
  paint(ctx, width, height);
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The dark oak grain on the cabin table's legs. It matches the wood painted for
 * the rest of the furniture.
 *
 * Takes no parameters. Returns a 32-pixel tile of banded oak. Creates a
 * canvas. Call only when a page can paint.
 */
function woodGrain(): CanvasTexture {
  return pixelTile(32, 32, (ctx, w, h) => {
    ctx.fillStyle = "#6b4423";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? "#4a2e16" : "#8a5a32";
      ctx.fillRect(0, y, w, 2);
    }
  });
}

/**
 * The round plank table from the cabin, with its iron band, rivets, and legs.
 *
 * Takes no parameters. Returns the table group. The cabin and the builder
 * both use this mesh so a placed table is the same model. The origin sits on
 * the floor. The click kind is left unset here, so a placed copy is not the
 * writing desk. Builds every mesh onto that group. Painted overlays are
 * added only when the page can load the cabin textures.
 */
export function makeRoundTable(): Group {
  const table = new Group();
  const TABLE_RADIUS = 1.2;
  // Leg spots and the apron were authored for a 0.9 m radius, then scaled
  // with the top so a wider table keeps the same stance.
  const TABLE_SCALE = TABLE_RADIUS / 0.9;
  const TABLE_TINT = 0x56565e;
  const TABLE_EDGE_TINT = 0x6e5240;
  const IRON_TINT = 0x5c5a5c;
  const RIVET_COUNT = 22;
  const RIVET_R = 0.016;
  const TABLE_THICK = 0.088;
  const BAND_H = 0.058;
  const BAND_DROP = 0.014;
  const BAND_OUT = 0.026;
  const LEG_R = 0.13;
  const TABLE_RIVET_TINT = 0x34302e;
  const textures = cabinTextures();
  const ironMat = new MeshLambertMaterial({ color: IRON_TINT });
  const tablePlanks = textures ? tilingTexture(textures.planks) : undefined;
  if (tablePlanks) {
    tablePlanks.repeat.set(1, 2.5);
    tablePlanks.anisotropy = 8;
  }
  const plankTop = flatLambert(TABLE_TINT, tablePlanks);
  const edgeTex = textures ? tilingTexture(textures.boards) : undefined;
  if (edgeTex) {
    edgeTex.repeat.set(9, 0.18);
  }
  const tableEdge = flatLambert(TABLE_EDGE_TINT, edgeTex);
  const top = new Mesh(
    new CylinderGeometry(TABLE_RADIUS, TABLE_RADIUS, TABLE_THICK, 40),
    [tableEdge, plankTop, tableEdge],
  );
  // The cylinder is centred, so the top face lands on ROUND_TABLE_TOP.
  top.position.y = ROUND_TABLE_TOP - TABLE_THICK / 2;
  table.add(top);
  const band = new Mesh(
    new CylinderGeometry(TABLE_RADIUS + BAND_OUT, TABLE_RADIUS + BAND_OUT, BAND_H, 40, 1, true),
    ironMat,
  );
  // The iron band sits just under the top, proud of the rim, so the edge
  // reads as a bound table rather than a bare disc.
  band.position.y = ROUND_TABLE_TOP - BAND_DROP - BAND_H / 2;
  table.add(band);
  const lip = new Mesh(new TorusGeometry(TABLE_RADIUS + 0.005, 0.016, 5, 40), ironMat);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = ROUND_TABLE_TOP;
  table.add(lip);
  const TABLE_RIM_LIGHT = 0x5a524a;
  const TABLE_STRAP_W = 0.09;
  const TABLE_STRAP_TINT = 0x2c2622;
  const TABLE_STUDS = 30;
  const rimLight = new Mesh(new TorusGeometry(TABLE_RADIUS + 0.004, 0.007, 4, 64), flatLambert(TABLE_RIM_LIGHT));
  rimLight.rotation.x = Math.PI / 2;
  rimLight.position.y = ROUND_TABLE_TOP + 0.011;
  table.add(rimLight);
  const strapMat = flatLambert(TABLE_STRAP_TINT);
  const bevel = new Mesh(
    new RingGeometry(TABLE_RADIUS - TABLE_STRAP_W, TABLE_RADIUS + 0.002, 64),
    strapMat,
  );
  bevel.rotation.x = -Math.PI / 2;
  bevel.position.y = ROUND_TABLE_TOP + 0.003;
  table.add(bevel);
  const studs = new InstancedMesh(new SphereGeometry(0.016, 6, 3), flatLambert(0x4a423c), TABLE_STUDS);
  const studSpot = new Object3D();
  for (let i = 0; i < TABLE_STUDS; i += 1) {
    const a = (i / TABLE_STUDS) * Math.PI * 2;
    // Studs sit on the strap's midline, flattened so they read as nail heads
    // rather than balls sitting on the boards.
    const r = TABLE_RADIUS - TABLE_STRAP_W / 2;
    studSpot.position.set(Math.cos(a) * r, ROUND_TABLE_TOP + 0.004, Math.sin(a) * r);
    studSpot.scale.set(1, 0.5, 1);
    studSpot.updateMatrix();
    studs.setMatrixAt(i, studSpot.matrix);
  }
  table.add(studs);
  if (textures) {
    const TABLE_PLANK_TONES = [0.12, -0.22, 0.05, -0.1, 0.16, -0.28, 0.08, -0.06, 0.14, -0.18];
    const TABLE_SHEEN = 0.2;
    const TABLE_SHEEN_Z = -0.45;
    const plankToneTex = pixelTile(240, 240, (ctx, w, h) => {
      const bw = w / TABLE_PLANK_TONES.length;
      TABLE_PLANK_TONES.forEach((tone, i) => {
        ctx.fillStyle = tone >= 0 ? `rgba(196,118,58,${tone})` : `rgba(18,8,2,${-tone})`;
        ctx.fillRect(Math.round(i * bw), 0, Math.round(bw), h);
        for (let k = 0; k < 2; k += 1) {
          const x = Math.round(i * bw + bw * (0.25 + 0.45 * k + 0.1 * ((i * 7 + k * 3) % 3)));
          ctx.fillStyle = "rgba(18,8,2,0.14)";
          ctx.fillRect(x, (i * 37 + k * 90) % h, 1, h * 0.55);
        }
      });
    });
    const plankTone = new Mesh(
      new CircleGeometry(TABLE_RADIUS - 0.008, 48),
      new MeshBasicMaterial({ map: plankToneTex, transparent: true, depthWrite: false }),
    );
    plankTone.rotation.x = -Math.PI / 2;
    plankTone.position.y = ROUND_TABLE_TOP + 0.0012;
    table.add(plankTone);
    const sheenTex = pixelTile(60, 60, (ctx, w, h) => {
      // The sheen is shifted toward the hearth, so the warm pool sits on the
      // far side of the table rather than in the middle of the scroll.
      const cy = h * (0.5 - TABLE_SHEEN_Z / (2 * TABLE_RADIUS));
      const gradient = ctx.createRadialGradient(w / 2, h - cy, 0, w / 2, h - cy, w * 0.55);
      gradient.addColorStop(0, `rgba(255,168,92,${TABLE_SHEEN})`);
      gradient.addColorStop(0.55, `rgba(255,150,80,${TABLE_SHEEN * 0.4})`);
      gradient.addColorStop(1, "rgba(255,140,70,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    });
    const sheen = new Mesh(
      new CircleGeometry(TABLE_RADIUS - 0.008, 48),
      new MeshBasicMaterial({ map: sheenTex, transparent: true, depthWrite: false, blending: AdditiveBlending }),
    );
    sheen.rotation.x = -Math.PI / 2;
    sheen.position.y = ROUND_TABLE_TOP + 0.0016;
    table.add(sheen);
  }
  const rivets = new InstancedMesh(new SphereGeometry(RIVET_R, 6, 4), flatLambert(TABLE_RIVET_TINT), RIVET_COUNT * 2);
  const rivetSpot = new Object3D();
  for (let i = 0; i < RIVET_COUNT * 2; i += 1) {
    const row = i % 2;
    // Two staggered rows around the band, so the rivets do not line up as a
    // single ring.
    const a = ((Math.floor(i / 2) + row * 0.5) / RIVET_COUNT) * Math.PI * 2;
    const ry = ROUND_TABLE_TOP - BAND_DROP - (RIVET_R + 0.004) - row * (BAND_H - 2 * RIVET_R - 0.008);
    rivetSpot.position.set(
      Math.cos(a) * (TABLE_RADIUS + BAND_OUT + RIVET_R * 0.45),
      ry,
      Math.sin(a) * (TABLE_RADIUS + BAND_OUT + RIVET_R * 0.45),
    );
    rivetSpot.updateMatrix();
    rivets.setMatrixAt(i, rivetSpot.matrix);
  }
  table.add(rivets);
  const apron = new Mesh(
    new CylinderGeometry(0.7 * TABLE_SCALE, 0.7 * TABLE_SCALE, 0.16, 28, 1, true),
    tableEdge,
  );
  // The apron hangs under the top, hiding the leg tops from a seated view.
  apron.position.y = ROUND_TABLE_TOP - TABLE_THICK - 0.08;
  table.add(apron);
  const legWood = textures ? flatLambert(0x6a4324, woodGrain()) : flatLambert(0x6a4324);
  const legSpots = [
    [0.55, 0.42],
    [-0.52, 0.46],
    [0.4, -0.5],
    [-0.46, -0.4],
  ];
  for (const spot of legSpots) {
    spot[0] = (spot[0] ?? 0) * TABLE_SCALE;
    spot[1] = (spot[1] ?? 0) * TABLE_SCALE;
    const legH = ROUND_TABLE_TOP - TABLE_THICK;
    // Legs taper toward the top and stop under the boards, so the origin
    // stays on the floor.
    const leg = new Mesh(new CylinderGeometry(LEG_R * 0.88, LEG_R, legH, 8), legWood);
    leg.position.set(spot[0] ?? 0, legH / 2, spot[1] ?? 0);
    table.add(leg);
    for (const [cy, ch] of [[legH - 0.2, 0.06], [0.2, 0.07]] as const) {
      const collar = new Mesh(new CylinderGeometry(LEG_R * 1.22, LEG_R * 1.22, ch, 8), legWood);
      collar.position.set(spot[0] ?? 0, cy, spot[1] ?? 0);
      table.add(collar);
    }
    const foot = new Mesh(new CylinderGeometry(LEG_R * 1.25, LEG_R * 1.35, 0.08, 8), ironMat);
    foot.position.set(spot[0] ?? 0, 0.04, spot[1] ?? 0);
    table.add(foot);
  }
  for (const [a, b] of [[0, 3], [1, 2]] as const) {
    const from = legSpots[a] ?? [0, 0];
    const to = legSpots[b] ?? [0, 0];
    const dx = (to[0] ?? 0) - (from[0] ?? 0);
    const dz = (to[1] ?? 0) - (from[1] ?? 0);
    const rail = new Mesh(new BoxGeometry(0.09, 0.08, Math.hypot(dx, dz)), legWood);
    rail.position.set(
      ((from[0] ?? 0) + (to[0] ?? 0)) / 2,
      0.2 + (a === 0 ? 0 : 0.085),
      ((from[1] ?? 0) + (to[1] ?? 0)) / 2,
    );
    // The rail's length is along local z, so yaw aims that axis at the other
    // leg. The second pair sits a little higher so the two rails clear.
    rail.rotation.y = Math.atan2(dx, dz);
    table.add(rail);
  }
  return table;
}
