import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  HOVER_LIFT,
  HOVER_OUT,
  HOVER_POP_S,
  SCROLL_LENGTH,
  SCROLL_LENGTH_SCALE_MAX,
  SCROLL_RADIUS,
  SEAT_PITCH,
  SEATS_PER_CUBBY,
  SHELF_COLS,
  SHELF_ROWS,
  bayContaining,
  cubbyInnerHeight,
  draftSlotPositions,
  hoverBorderColor,
  hoverPop,
  nearestIndex,
  nextOpenSeat,
  nextSeatIn,
  preferredCubbyOrder,
  shelfBayRanges,
  shelfFloorTops,
} from "../src/shelf-layout.ts";

const FRONT_X = -1.775; // SHELF_FRONT - 0.055, the front roll's centre in the hall
const INNER_BACK = -2.34;

/**
 * The rack is three columns by four rows, and each bay is wide enough for a six-scroll row.
 */
test("the rack is three columns by four rows", () => {
  assert.equal(SHELF_COLS, 3);
  assert.equal(SHELF_ROWS, 4);
  assert.equal(shelfBayRanges().length, 3);
  assert.equal(shelfFloorTops().length, 4);
  for (const [z0, z1] of shelfBayRanges()) {
    assert.ok(z1 - z0 > SEATS_PER_CUBBY * SCROLL_RADIUS * 2, `bay ${z0.toFixed(3)}..${z1.toFixed(3)} cannot hold ${SEATS_PER_CUBBY} scrolls`);
  }
});

/**
 * Each cubby has spare room around the six-scroll row, not a tight fit.
 */
test("each cubby has room around the six-scroll row", () => {
  const row = SEAT_PITCH * (SEATS_PER_CUBBY - 1) + SCROLL_RADIUS * 2;
  for (const [z0, z1] of shelfBayRanges()) {
    assert.ok(z1 - z0 > row + 0.24, `bay ${z0.toFixed(3)}..${z1.toFixed(3)} is tight around the row`);
  }
});

/**
 * A pointer on a scroll, or nearer to one seat than the other, picks that scroll.
 */
test("a pointer on a scroll picks that scroll", () => {
  const seats = [
    { x: -2, y: 1, z: 0 },
    { x: -2, y: 1, z: SEAT_PITCH },
  ];
  assert.equal(nearestIndex({ x: -2, y: 1, z: 0 }, seats), 0);
  assert.equal(nearestIndex({ x: -2, y: 1, z: SEAT_PITCH }, seats), 1);
  assert.equal(nearestIndex({ x: -2, y: 1.2, z: SEAT_PITCH * 0.2 }, seats), 0);
});

/**
 * A hovered roll eases out of the cubby and back, and the hall applies that ease before placing the scroll.
 */
test("a hovered roll eases out of the cubby and back", () => {
  assert.equal(hoverPop(0), 0);
  assert.equal(hoverPop(1), 1);
  assert.ok(hoverPop(0.25) < 0.25, "the start is slower than a straight clock");
  assert.ok(hoverPop(0.75) > 0.75, "the middle is ahead, so the return can slow down");
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const pop = hall.slice(hall.indexOf("function updateScrollPop"), hall.indexOf("function project"));
  const place = pop.indexOf("scroll.root.position.set");
  assert.match(pop.slice(0, place), /hoverPop\(scroll\.pop\)/);
});

/**
 * A cubby is tall enough for a scroll plus the hover lift, and the pop is slow enough to see.
 */
test("a cubby is tall enough for a scroll and a slower hover pop", () => {
  assert.ok(cubbyInnerHeight() > SCROLL_RADIUS * 2 + HOVER_LIFT);
  assert.ok(HOVER_OUT > SCROLL_RADIUS * 2);
  assert.ok(HOVER_POP_S >= 0.7);
});

/**
 * Each cubby holds six scrolls in one even row on the floor, inside the bay, and hover colours differ by cubby.
 */
test("each cubby holds six scrolls in one even row on the floor", () => {
  const half = (SCROLL_LENGTH * SCROLL_LENGTH_SCALE_MAX) / 2;
  const slots = draftSlotPositions(FRONT_X);
  assert.equal(SEATS_PER_CUBBY, 6);
  assert.equal(slots.length, 72);
  for (let cubby = 0; cubby < SHELF_ROWS * SHELF_COLS; cubby += 1) {
    const seats = slots.filter((slot) => slot.cubby === cubby).sort((a, b) => a.seat - b.seat);
    assert.equal(seats.length, 6);
    const ys = new Set(seats.map((slot) => slot.y.toFixed(4)));
    // One even row means every seat in the cubby shares a height.
    assert.equal(ys.size, 1);
    const zs = seats.map((slot) => slot.z);
    for (let i = 1; i < zs.length; i += 1) {
      const step = (zs[i] ?? 0) - (zs[i - 1] ?? 0);
      assert.ok(Math.abs(step - SEAT_PITCH) < 0.0001);
      assert.ok(step > SCROLL_RADIUS * 2);
    }
    const bay = bayContaining(seats[0]?.z ?? 0);
    assert.ok(bay);
    const edgeGap = (zs[1] ?? 0) - (zs[0] ?? 0) - SCROLL_RADIUS * 2;
    const leftGap = Math.min(...zs) - SCROLL_RADIUS - bay[0];
    const rightGap = bay[1] - Math.max(...zs) - SCROLL_RADIUS;
    assert.ok(leftGap > edgeGap && rightGap > edgeGap);
  }

  for (const slot of slots) {
    const bay = bayContaining(slot.z);
    assert.ok(bay, `slot z ${slot.z} is not in a bay`);
    assert.ok(slot.z - SCROLL_RADIUS > bay[0]);
    assert.ok(slot.z + SCROLL_RADIUS < bay[1]);
    const floorY = shelfFloorTops()[slot.row] ?? 0;
    assert.ok(slot.y - SCROLL_RADIUS >= floorY - 0.001);
    assert.ok(slot.y + SCROLL_RADIUS + HOVER_LIFT < floorY + cubbyInnerHeight());
    assert.ok(Math.abs(slot.x + half - FRONT_X) < 0.001);
    assert.ok(slot.x - half > INNER_BACK);
    assert.ok(slot.x + half <= FRONT_X + 0.001);
    assert.equal(slot.cubby, slot.row * SHELF_COLS + cubbiesIndex(slot.z));
  }

  assert.notEqual(hoverBorderColor(0), hoverBorderColor(1));
  assert.notEqual(hoverBorderColor(1), hoverBorderColor(2));
});

/**
 * Empty cubbies fill from eye level, a cubby keeps free seats until it is full, and a full rack has no open seat.
 */
test("empty cubbies fill from eye level, and a cubby keeps free seats", () => {
  const order = preferredCubbyOrder();
  assert.equal(order.length, SHELF_ROWS * SHELF_COLS);
  assert.equal(nextOpenSeat([])?.cubby, order[0]);
  assert.equal(nextOpenSeat([])?.seat, 0);
  assert.equal(nextSeatIn(order[0] ?? 0, [{ cubby: order[0] ?? 0, seat: 0 }]), 1);
  const fullFirst = Array.from({ length: SEATS_PER_CUBBY }, (_, seat) => ({ cubby: order[0] ?? 0, seat }));
  assert.equal(nextOpenSeat(fullFirst)?.cubby, order[1]);
  const every = order.flatMap((cubby) => Array.from({ length: SEATS_PER_CUBBY }, (_, seat) => ({ cubby, seat })));
  assert.equal(nextOpenSeat(every), null);
});

/**
 * Column index of the bay that contains this Z, counting from the far end of the rack.
 */
function cubbiesIndex(z: number): number {
  const bays = [...shelfBayRanges()].reverse();
  return bays.findIndex((bay) => z >= bay[0] && z <= bay[1]);
}
