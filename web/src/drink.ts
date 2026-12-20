// The mug lifts to the mouth, holds for a long gulp, then is set back down.
// Only after it lands does the room start to swim (DRINK_AFTER_MS).

export const DRINK_LIFT_MS = 2800;
export const DRINK_AFTER_MS = 1200;

/**
 * The mug during a drink: how high it has lifted, whether the gulp is in
 * progress, whether it has been set down, and whether the room should start to
 * swim.
 */
export type DrinkPose = {
  lift: number;
  gulp: boolean;
  down: boolean;
  drunk: boolean;
};

/**
 * Where the mug is after this much of a drink.
 *
 * `elapsed` is milliseconds since the drink started. `liftMs` is how long the
 * lift, hold, and set-down take, and defaults to DRINK_LIFT_MS. Returns the
 * mug pose. It rises slowly, holds at the mouth for one long pull, then
 * settles back down. The room is marked drunk only after the mug has been
 * down for DRINK_AFTER_MS. Does not move the mug mesh or play the gulp.
 */
export function drinkPose(elapsed: number, liftMs = DRINK_LIFT_MS): DrinkPose {
  const span = Math.max(0, liftMs);
  // A zero span is treated as already finished, so a skipped animation still
  // lands the mug instead of dividing by zero.
  const k = span === 0 ? 1 : Math.min(1, Math.max(0, elapsed) / span);
  // Slow rise, long hold at the mouth for one big pull, then a settled set-down.
  const up = k < 0.34 ? k / 0.34 : k < 0.72 ? 1 : Math.max(0, 1 - (k - 0.72) / 0.28);
  const lift = up * up * (3 - 2 * up);
  const atMouth = k >= 0.34 && k < 0.72;
  const down = k >= 1;
  return {
    lift,
    gulp: atMouth,
    down,
    drunk: down && elapsed >= span + DRINK_AFTER_MS,
  };
}
