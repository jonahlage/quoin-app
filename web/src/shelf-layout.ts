import { smoothstep } from "./hall-frame.ts";

// Scroll-rack cubbies. Rolls point out of the case (axis along x, circular end toward the
// room) so the end is what you grab. Three columns by four rows. A cubby holds several
// rolls side by side, each with its own seat.

export const SHELF_ROWS = 4;
export const SHELF_COLS = 3;
export const SEATS_PER_CUBBY = 6;
export const SHELF_Z0 = -1.36;
export const SHELF_Z1 = 1.46;
export const SHELF_BOARD_BOTTOM = 0.26;
export const SHELF_TOP_BOARD = 2.56;
export const SHELF_BOARD_H = 0.035; // half-thickness of a shelf board
export const SHELF_DIVIDER_HALF = 0.025;

// Nominal draft roll. Hall builds the mesh from these so a layout change cannot drift from the geometry.
export const SCROLL_LENGTH = 0.36;
// Sized from the spacing sketch: six circles, center pitch 45.6px, diameter 40px,
// in a 334px cubby. The row is centred, so the side gaps are larger than the gaps
// between circles. Radius is small enough that this pitch fits the narrowest cubby.
export const SCROLL_RADIUS = 0.045;
export const SEAT_PITCH = SCROLL_RADIUS * 2 * (45.6 / 40);
export const SCROLL_LENGTH_SCALE_MAX = 1.1; // layoutShelf staggers length up to this
export const HOVER_LIFT = 0.1;
export const HOVER_OUT = 0.22; // slides the end clear of the cubby so the name can sit above it
export const HOVER_POP_S = 0.85; // seconds for the pop to finish; a snap read as too fast

/**
 * How far a hovered roll has come out of its cubby.
 *
 * `k` is straight clock progress from 0 to 1. Returns the eased amount. The
 * clock runs straight, and the roll eases so it does not pop out or drop back
 * with a jerk. Does not move a roll.
 */
export function hoverPop(k: number): number {
  return smoothstep(k);
}
export const HOVER_BORDER_COLORS = [0xf2d48a, 0x8fd0ff, 0xff9a8a, 0xb6e6a0, 0xe2b6ff, 0xffc48a];

/**
 * The height of shelf board k, spaced from the bottom board up to the top of the
 * case.
 *
 * `k` is the board index, 0 at the bottom through SHELF_ROWS at the top.
 * Returns the board's centre height. Does not build a mesh.
 */
export function shelfBoardY(k: number): number {
  return SHELF_BOARD_BOTTOM + (k * (SHELF_TOP_BOARD - SHELF_BOARD_BOTTOM)) / SHELF_ROWS;
}

/**
 * The z span of each column of cubbies, pulled in by the dividers so a roll sits
 * in the clear opening.
 *
 * Takes no parameters. Returns one `[z0, z1]` pair per column, left as the
 * rack's own z. The outer columns keep the case sides; inner edges lose half
 * a divider. Does not build a mesh.
 */
export function shelfBayRanges(): Array<[number, number]> {
  const colW = (SHELF_Z1 - SHELF_Z0) / SHELF_COLS;
  const bays: Array<[number, number]> = [];
  for (let j = 0; j < SHELF_COLS; j += 1) {
    const z0 = SHELF_Z0 + j * colW;
    bays.push([
      z0 + (j === 0 ? 0 : SHELF_DIVIDER_HALF),
      z0 + colW - (j === SHELF_COLS - 1 ? 0 : SHELF_DIVIDER_HALF),
    ]);
  }
  return bays;
}

/**
 * The top face of each shelf board, which is the floor a roll rests on.
 *
 * Takes no parameters. Returns one height per row, from the bottom cubby up.
 * Each height is the board centre plus half the board thickness. Does not
 * build a mesh.
 */
export function shelfFloorTops(): number[] {
  const floors: number[] = [];
  for (let k = 0; k < SHELF_ROWS; k += 1) {
    floors.push(shelfBoardY(k) + SHELF_BOARD_H);
  }
  return floors;
}

/**
 * The clear height inside a cubby, from the top of one board to the underside of
 * the next.
 *
 * Takes no parameters. Returns that height. The row pitch loses a full board
 * thickness, because each board is counted as two half-thicknesses. Does not
 * build a mesh.
 */
export function cubbyInnerHeight(): number {
  return (SHELF_TOP_BOARD - SHELF_BOARD_BOTTOM) / SHELF_ROWS - 2 * SHELF_BOARD_H;
}

/**
 * Where one draft roll sits: its place in the room, and the row, cubby, and seat
 * that place belongs to.
 */
export type DraftSlot = {
  x: number;
  y: number;
  z: number;
  row: number;
  cubby: number;
  seat: number;
};

/**
 * A cubby and a seat inside it. One cubby holds several rolls side by side, each
 * on its own seat.
 */
export type ShelfSeat = {
  cubby: number;
  seat: number;
};

/**
 * The rim colour for a seat. Neighbours in one cubby take different colours, so
 * two rolls beside each other stay easy to tell apart.
 *
 * `seat` is the seat index. Negative seats wrap the same way as positive ones.
 * Returns a colour from HOVER_BORDER_COLORS, or the first colour if the table
 * is empty. Does not paint a mesh.
 */
export function hoverBorderColor(seat: number): number {
  const index = ((seat % HOVER_BORDER_COLORS.length) + HOVER_BORDER_COLORS.length) % HOVER_BORDER_COLORS.length;
  return HOVER_BORDER_COLORS[index] ?? 0xf2d48a;
}

/**
 * The cubbies in the order a new roll should try them: the eye-level rows first,
 * then the rows below and above, left to right within a row.
 *
 * Takes no parameters. Returns cubby indices. Rows past SHELF_ROWS are
 * dropped, so a shorter rack still fills. Does not place a roll.
 */
export function preferredCubbyOrder(): number[] {
  const rows = [1, 2, 0, 3].filter((row) => row < SHELF_ROWS);
  const order: number[] = [];
  for (const row of rows) {
    for (let col = 0; col < SHELF_COLS; col += 1) {
      order.push(row * SHELF_COLS + col);
    }
  }

  return order;
}

/**
 * The first free seat in a cubby, or -1 when every seat in that cubby is taken.
 *
 * `cubby` is the cubby index. `taken` is the seats already filled. Returns
 * the lowest free seat in that cubby. Does not mark the seat taken.
 */
export function nextSeatIn(cubby: number, taken: readonly ShelfSeat[]): number {
  for (let seat = 0; seat < SEATS_PER_CUBBY; seat += 1) {
    if (!taken.some((item) => item.cubby === cubby && item.seat === seat)) {
      return seat;
    }
  }

  return -1;
}

/**
 * The next free seat, walking the cubbies in the preferred order. A full rack
 * gives null.
 *
 * `taken` is the seats already filled. Returns the first free cubby and seat,
 * or null when every seat is taken. Does not mark the seat taken.
 */
export function nextOpenSeat(taken: readonly ShelfSeat[]): ShelfSeat | null {
  for (const cubby of preferredCubbyOrder()) {
    const seat = nextSeatIn(cubby, taken);
    if (seat >= 0) {
      return { cubby, seat };
    }
  }

  return null;
}

/**
 * A place for every seat. frontX is the room-facing end of a roll, and the
 * centre sits half a length back, so the end on show is the end a person takes.
 * Seats in one cubby are spaced across its width so each end stays readable.
 *
 * `frontX` is the x of the roll's room-facing end. Returns one slot per seat,
 * row by row. Bays are reversed so columns run left to right from the shelf
 * stand, where +z is left. Does not build a mesh.
 */
export function draftSlotPositions(frontX: number): DraftSlot[] {
  const floors = shelfFloorTops();
  const bays = [...shelfBayRanges()].reverse(); // left to right from the shelf stand (+z is left)
  // Half of the longest staggered roll, so even a long draft still shows its
  // end at frontX.
  const half = (SCROLL_LENGTH * SCROLL_LENGTH_SCALE_MAX) / 2;
  const slots: DraftSlot[] = [];
  for (let row = 0; row < floors.length; row += 1) {
    const floorY = floors[row] ?? 0.3;
    bays.forEach(([z0, z1], col) => {
      const cubby = row * SHELF_COLS + col;
      const mid = (z0 + z1) / 2;
      const rowSpan = SEAT_PITCH * (SEATS_PER_CUBBY - 1);
      for (let seat = 0; seat < SEATS_PER_CUBBY; seat += 1) {
        slots.push({
          x: frontX - half,
          // The roll rests on its radius above the cubby floor.
          y: floorY + SCROLL_RADIUS,
          z: mid - rowSpan / 2 + seat * SEAT_PITCH,
          row,
          cubby,
          seat,
        });
      }
    });
  }

  return slots;
}

/**
 * The index of the place nearest this point, or -1 when there are no places. The
 * point and the places have to share one coordinate space. A shelf-local home
 * compared with a world hit lands about a shelf-shift to one side.
 *
 * `point` is the query. `places` is the list of candidate points. Returns the
 * nearest index, using squared distance so a square root is not needed. Does
 * not move a roll.
 */
export function nearestIndex(
  point: { x: number; y: number; z: number },
  places: ReadonlyArray<{ x: number; y: number; z: number }>,
): number {
  let best = -1;
  let bestDist = Infinity;
  places.forEach((place, index) => {
    const dist = (place.x - point.x) ** 2 + (place.y - point.y) ** 2 + (place.z - point.z) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  });
  return best;
}

/**
 * The column whose z range contains this z. A point in a divider, or outside the
 * rack, has no bay.
 *
 * `z` is the query in the rack's local z. Returns the matching `[z0, z1]`, or
 * null. Does not build a mesh.
 */
export function bayContaining(z: number): [number, number] | null {
  for (const bay of shelfBayRanges()) {
    if (z >= bay[0] && z <= bay[1]) {
      return bay;
    }
  }
  return null;
}
