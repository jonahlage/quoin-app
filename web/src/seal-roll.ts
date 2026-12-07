// The seal roll. k goes from 0 (the sheet lying open) to 1 (the wax is down).
// The near edge, toward the sitter, rises into the tube. The far edge stays put.
// Shifts are fractions of the sheet's depth. Positive tubeAlong is the near edge.

/**
 * How a sheet looks while it becomes a roll: how far the roll has gone, the
 * scale and shift of the flat sheet, where the tube sits, and whether the sheet
 * and the tube are still drawn.
 */
export type SealRollPose = {
  roll: number;
  sheetScale: number;
  sheetShift: number;
  tubeAlong: number;
  sheetVisible: boolean;
  tubeVisible: boolean;
};

/**
 * The pose from an open sheet at 0 to the wax down at 1. The near edge, toward
 * the sitter, rises into the tube, and the far edge stays put.
 */
export function sealRollPose(k: number): SealRollPose {
  const t = Math.min(1, Math.max(0, k));
  const roll = Math.min(1, t / 0.72);
  const sheetScale = Math.max(0.02, 1 - roll);
  const settle = roll <= 0.82 ? 0 : (roll - 0.82) / 0.18;
  const edge = sheetScale - 0.5;
  return {
    roll,
    sheetScale,
    sheetShift: (sheetScale - 1) * 0.5,
    tubeAlong: settle >= 1 ? 0 : edge * (1 - settle),
    sheetVisible: roll < 0.98,
    tubeVisible: roll > 0.04,
  };
}

/**
 * The pose from a finished roll at 0 to an open sheet at 1. The far edge stays,
 * and the near edge drops back toward the sitter.
 */
export function sealUnrollPose(k: number): SealRollPose {
  return sealRollPose(1 - Math.min(1, Math.max(0, k)));
}
