// Top-down places on the round table. +z is toward the person sitting, -z is the
// far side, -x is left. The scroll owns the middle. The far-right stays empty.

export const TABLE_RADIUS = 1.2;

export const SCROLL_XZ = { x: 0, z: 0.22 };
export const SCROLL_WIDTH = 0.56;
export const SCROLL_DEPTH = 0.82;

// Far-left, above the coins, pulled in from the rim.
export const RAVEN_XZ = { x: -0.674, z: -0.438 };

export const COIN_RADIUS = 0.075;

// Loose coins sit just to the right of the stacks, spread apart. A flip lands on the same centre.
export const COIN_XZ: Array<{ x: number; z: number }> = [
  { x: -0.7, z: -0.06 },
  { x: -0.54, z: 0.2 },
  { x: -0.66, z: 0.5 },
];

// The same close group, shifted right together. count is how many discs high.
export const COIN_STACKS: Array<{ x: number; z: number; count: number }> = [
  { x: -0.98, z: 0.28, count: 5 },
  { x: -0.88, z: 0.46, count: 3 },
  { x: -0.78, z: 0.28, count: 2 },
];

/**
 * Every coin centre on the table: the loose coins and the foot of each stack.
 *
 * Takes no parameters. Returns the loose centres first, then each stack's
 * centre. A flipped coin comes back down on the same centre. Does not move
 * any coin.
 */
export function coinSpots(): Array<{ x: number; z: number }> {
  return [
    ...COIN_XZ,
    ...COIN_STACKS.map((stack) => ({ x: stack.x, z: stack.z })),
  ];
}

/**
 * True when every coin centre is at least a landing gap from the others, so a
 * coin set back down on its own centre does not overlap a neighbour.
 *
 * `gap` is the least distance between centres. It defaults to two coin radii
 * plus a small landing margin. Returns false as soon as any pair is closer
 * than that. Does not move any coin.
 */
export function coinsSeparated(gap = COIN_RADIUS * 2 + 0.04): boolean {
  const spots = coinSpots();
  for (let i = 0; i < spots.length; i += 1) {
    for (let j = i + 1; j < spots.length; j += 1) {
      const a = spots[i];
      const b = spots[j];
      if (!a || !b) {
        continue;
      }
      if (Math.hypot(a.x - b.x, a.z - b.z) < gap) {
        return false;
      }
    }
  }
  return true;
}

// Right of the scroll, level with its far third, about three quarters across.
export const INK_XZ = { x: 0.6, z: -0.04 };

// Lower right, past the ink, toward the sitter's right hand.
export const MUG_XZ = { x: 0.634, z: 0.634 };
