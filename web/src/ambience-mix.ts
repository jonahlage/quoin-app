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
 * How much of the outdoor bed is heard from the doors. The porch is fully
 * outside, and open glass indoors lets through about three quarters of however
 * far the doors stand open.
 */
export function outdoorLevel(doors: number, onPorch: boolean): number {
  if (onPorch) {
    return 1;
  }

  return Math.min(1, Math.max(0, doors)) * 0.72;
}

/**
 * The outdoor mix at the front door and the covered porch, which share one bed
 * of water, wind, and night. Open glass indoors still lets a little of that bed
 * through, quieter than the porch.
 */
export function outsideEarMix(atFront: number, onPorch: number, doorOpen: number): StanceMix {
  const front = Math.min(1, Math.max(0, atFront));
  const porch = Math.min(1, Math.max(0, onPorch));
  const outside = Math.max(front, porch);
  if (outside > 0.02) {
    return stanceMix(outside, 0, outside);
  }

  const doors = Math.min(1, Math.max(0, doorOpen));
  return stanceMix(doors * 0.72, 0, 0);
}

/**
 * Pack outdoors, front, and porch into one mix, with each part clamped between 0
 * and 1 so later gain math can trust it.
 */
export function stanceMix(outdoors: number, front = 0, porch = 0): StanceMix {
  return {
    outdoors: Math.min(1, Math.max(0, outdoors)),
    front: Math.min(1, Math.max(0, front)),
    porch: Math.min(1, Math.max(0, porch)),
  };
}

/**
 * Loudness of each bed for where the listener is standing. Mute cuts every bed.
 * With no explicit mix, the outdoors amount is treated as the porch and night
 * blend, the way open doors sound.
 */
export function bedGains(outdoors: number, muted: boolean, mix?: StanceMix): BedGains {
  if (muted) {
    return { fire: 0, river: 0, frogs: 0, wind: 0, crickets: 0 };
  }

  const out = Math.min(1, Math.max(0, outdoors));
  // Without an explicit stance mix, treat outdoors as a porch/night blend (doors open).
  const front = mix ? Math.min(1, Math.max(0, mix.front)) : 0;
  const porch = mix ? Math.min(1, Math.max(0, mix.porch)) : out;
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
 * Milliseconds until the next owl or critter. The roll spreads a fixed window so
 * the calls do not land on a steady beat.
 */
export function oneShotGap(kind: "owl" | "critter", roll: number): number {
  const unit = Math.min(1, Math.max(0, roll));
  if (kind === "owl") {
    return 22000 + unit * 28000;
  }

  return 7000 + unit * 11000;
}
