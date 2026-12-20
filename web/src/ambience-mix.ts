// How loud each bed is. The fireplace distance is handled by a panner, so its
// gain is stance-weighted here. Outdoor beds get louder on the front approach
// (insects/night) and on the covered porch (water/wind). Mute is absolute.

/**
 * How loud each looping bed is: fire, river, frogs, wind, and crickets. Fire is
 * weighted by stance here because a panner already places it in the room.
 */
export type BedGains = {
  fire: number;
  river: number;
  frogs: number;
  wind: number;
  crickets: number;
};

/**
 * How far the listener is outdoors, on the front approach, and on the covered
 * porch. Each part runs from 0 to 1.
 */
export type StanceMix = {
  outdoors: number;
  front: number;
  porch: number;
};

/**
 * How much of the outdoor bed is heard from the doors.
 *
 * `doors` is how far the glass stands open, from 0 closed to 1 fully open.
 * `onPorch` is true when the listener is already on the covered porch.
 * Returns 1 on the porch. Indoors, returns about three quarters of the clamped
 * door opening, so a shut door still keeps the lake quiet. Does not change any
 * stored mix.
 */
export function outdoorLevel(doors: number, onPorch: boolean): number {
  if (onPorch) {
    return 1;
  }

  // Open glass still leaks some of the lake, but less than standing on the porch.
  return Math.min(1, Math.max(0, doors)) * 0.72;
}

/**
 * The outdoor mix at the front door and the covered porch, which share one bed
 * of water, wind, and night.
 *
 * `atFront` and `onPorch` are how far the listener is on those stands, each
 * from 0 to 1. `doorOpen` is how far the glass stands open. Returns a stance
 * mix with outdoors and porch set together when the listener is outside, or a
 * quieter indoor leak when the doors are the only path. Does not store the mix.
 */
export function outsideEarMix(atFront: number, onPorch: number, doorOpen: number): StanceMix {
  const front = Math.min(1, Math.max(0, atFront));
  const porch = Math.min(1, Math.max(0, onPorch));
  // The front approach and the porch share one outdoor bed, so the stronger of
  // the two stands is the outdoor amount.
  const outside = Math.max(front, porch);
  if (outside > 0.02) {
    // Past a small threshold the listener is treated as fully on that stand,
    // so a near-zero blend does not flicker the outdoor beds.
    return stanceMix(outside, 0, outside);
  }

  const doors = Math.min(1, Math.max(0, doorOpen));
  // Indoors, open glass lets through the same leak outdoorLevel uses, with no
  // porch weight, because the listener is still in the room.
  return stanceMix(doors * 0.72, 0, 0);
}

/**
 * Pack outdoors, front, and porch into one mix.
 *
 * `outdoors` is how far the listener is outside. `front` and `porch` default
 * to 0 when the caller only knows the outdoor amount. Returns a mix with each
 * part clamped between 0 and 1 so later gain math can trust it. Does not
 * change any stored mix.
 */
export function stanceMix(outdoors: number, front = 0, porch = 0): StanceMix {
  return {
    outdoors: Math.min(1, Math.max(0, outdoors)),
    front: Math.min(1, Math.max(0, front)),
    porch: Math.min(1, Math.max(0, porch)),
  };
}

/**
 * Loudness of each bed for where the listener is standing.
 *
 * `outdoors` is how far the listener is outside, from 0 to 1. `muted` cuts
 * every bed when true. `mix` is the optional stance; with no mix, the outdoors
 * amount is treated as the porch and night blend, the way open doors sound.
 * Returns the five bed gains. Does not write them onto any audio node.
 */
export function bedGains(outdoors: number, muted: boolean, mix?: StanceMix): BedGains {
  if (muted) {
    return { fire: 0, river: 0, frogs: 0, wind: 0, crickets: 0 };
  }

  const out = Math.min(1, Math.max(0, outdoors));
  // Without an explicit stance mix, treat outdoors as a porch/night blend (doors open).
  const front = mix ? Math.min(1, Math.max(0, mix.front)) : 0;
  const porch = mix ? Math.min(1, Math.max(0, mix.porch)) : out;
  // Inside is what remains after the strongest outdoor stand. The 0.55 scale
  // keeps a half-open door from killing the hearth as if the listener had
  // already walked out.
  const inside = Math.max(0, 1 - Math.max(front, porch, out * 0.55));
  return {
    // Fire dominates inside; soft ember bleed outdoors.
    fire: 0.12 + inside * 0.5 + (1 - Math.max(front, porch)) * 0.08,
    // Water/wind on the covered porch looking at the lake.
    river: 0.04 + porch * 0.48 + out * 0.06,
    frogs: 0.02 + porch * 0.2 + front * 0.06 + out * 0.04,
    wind: 0.02 + porch * 0.28 + front * 0.08 + out * 0.04,
    // Insects/night on the front approach.
    crickets: 0.01 + front * 0.24 + out * 0.09,
  };
}

/**
 * Milliseconds until the next owl or critter.
 *
 * `kind` chooses the owl window or the shorter critter window. `roll` is a
 * 0-to-1 sample that spreads that window so the calls do not land on a steady
 * beat. Returns the wait in milliseconds. Does not schedule a timer.
 */
export function oneShotGap(kind: "owl" | "critter", roll: number): number {
  const unit = Math.min(1, Math.max(0, roll));
  if (kind === "owl") {
    // Owls wait most of half a minute, then up to another half, so a call
    // stays rare compared with the rustles.
    return 22000 + unit * 28000;
  }

  return 7000 + unit * 11000;
}
