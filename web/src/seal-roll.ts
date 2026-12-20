// The seal roll. k goes from 0 (the sheet lying open) to 1 (the wax is down).
// The near edge, toward the sitter, rises into the tube. The far edge stays put.
// Shifts are fractions of the sheet's depth. Positive tubeAlong is the near edge.

import { smoothstep } from "./hall-frame.ts";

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
 * The pose from an open sheet at 0 to the wax down at 1.
 *
 * `k` is seal progress. Values outside 0 to 1 are clamped. Returns the roll
 * pose. The near edge, toward the sitter, rises into the tube, and the far
 * edge stays put. The roll itself finishes at 72 percent, then the tube
 * settles onto the centre of the sheet. Does not move any mesh.
 */
export function sealRollPose(k: number): SealRollPose {
  const t = Math.min(1, Math.max(0, k));
  // The sheet finishes rolling before the wax, so the last stretch of k is
  // the tube settling rather than more of the paper disappearing.
  const roll = Math.min(1, t / 0.72);
  // A tiny leftover scale keeps the sheet from collapsing to a zero-size mesh
  // while it is still drawn.
  const sheetScale = Math.max(0.02, 1 - roll);
  // After 82 percent of the roll, the tube slides from the near edge toward
  // the sheet centre, so the finished roll sits in the middle of the page.
  const settle = roll <= 0.82 ? 0 : (roll - 0.82) / 0.18;
  const edge = sheetScale - 0.5;
  return {
    roll,
    sheetScale,
    // Halving the lost scale keeps the far edge planted while the near edge
    // walks in.
    sheetShift: (sheetScale - 1) * 0.5,
    tubeAlong: settle >= 1 ? 0 : edge * (1 - settle),
    sheetVisible: roll < 0.98,
    tubeVisible: roll > 0.04,
  };
}

/**
 * The pose from a finished roll at 0 to an open sheet at 1.
 *
 * `k` is unroll progress. Values outside 0 to 1 are clamped. Returns the same
 * pose shape as the roll, played backward: the far edge stays, and the near
 * edge drops back toward the sitter. Does not move any mesh.
 */
export function sealUnrollPose(k: number): SealRollPose {
  return sealRollPose(1 - Math.min(1, Math.max(0, k)));
}

/**
 * How far the stamp has pressed, from 0 above the sheet to 1 on the wax,
 * then back to 0.
 *
 * `k` is press progress. Values outside 0 to 1 are clamped. Returns how far
 * down the stamp is. The drop and the lift ease, so the stamp does not hit
 * or leave with a jerk. The middle holds on the wax. Does not move the stamp.
 */
export function sealPress(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  if (t < 0.35) {
    // First 35 percent is the drop onto the wax.
    return smoothstep(t / 0.35);
  }
  if (t < 0.62) {
    // Hold on the wax so the seal reads as pressed, not tapped.
    return 1;
  }
  // The remaining 38 percent lifts the stamp back off.
  return 1 - smoothstep((t - 0.62) / 0.38);
}

/**
 * How far the knife has dropped, from 0 above the scroll to 1 on the wax.
 *
 * `k` is drop progress. Values outside 0 to 1 are clamped. Returns the eased
 * drop. The blade eases in and out so it does not jump. Does not move the
 * knife mesh.
 */
export function knifeDrop(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
}
