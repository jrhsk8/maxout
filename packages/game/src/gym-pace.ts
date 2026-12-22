/** Gym's Pace mode math. */

const PACE_MAX_LINES = 230;

const PACE_RAMP_THRESHOLD = 110;

/** Per-modifier target curve, decoded from pace.asm's `targetTable`. */
const PACE_TARGET_TABLE: ReadonlyArray<{ base: number; ramp: number }> = [
  { base: 0, ramp: 0 },
  { base: 360, ramp: 75 },
  { base: 760, ramp: 110 },
  { base: 1150, ramp: 154 },
  { base: 1510, ramp: 229 },
  { base: 1900, ramp: 274 },
  { base: 2250, ramp: 359 },
  { base: 2650, ramp: 393 },
  { base: 3000, ramp: 478 },
  { base: 3390, ramp: 523 },
  { base: 3826, ramp: 522 },
  { base: 4140, ramp: 643 },
  { base: 4500, ramp: 717 },
  { base: 4920, ramp: 732 },
  { base: 5300, ramp: 787 },
  { base: 5640, ramp: 882 },
];

export function paceTargetHeadline(modifier: number): number {
  return modifier * 100000;
}

/** Flat for 110 lines and then climbs until 230. Uses the game's own rounding. */
function paceTargetMultiplier(modifier: number, lines: number): number {
  const row = PACE_TARGET_TABLE[modifier] ?? PACE_TARGET_TABLE[0];
  if (lines <= PACE_RAMP_THRESHOLD) return row.base;
  const d = lines - PACE_RAMP_THRESHOLD; // 1..120
  const quotient = Math.floor((d * 65536) / 120);
  const factorA = Math.floor(quotient / 256);
  const product = factorA * row.ramp;
  const rampContribution = Math.floor(product / 256) + (product % 256 >= 128 ? 1 : 0);
  return row.base + rampContribution;
}

export function pacePosition(modifier: number, score: number, lines: number): number | null {
  if (lines > PACE_MAX_LINES) return null;
  return score - paceTargetMultiplier(modifier, lines) * lines;
}
