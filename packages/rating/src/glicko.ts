/** The Glicko-2 math behind ranked ratings. */

import { glicko2 } from 'glicko2-lite';

import { type Glicko, SEED_DEVIATION, SEED_RATING, SEED_VOLATILITY } from '@trainer/data';

/** Glicko-2 system constant (tau) constraining volatility change. */
export const GLICKO_TAU = 0.5;

// New players move fast so they reach the right rating soon, and slow down after that.

/** A new player's changes are this many times bigger. */
export const PLACEMENT_BOOST_MAX = 3.0;
/** Below this deviation nothing is boosted. */
export const SETTLED_DEVIATION = 110;
/** The most a rating can move in one game. */
export const MAX_BOOSTED_DELTA = 160;

export function placementBoost(deviation: number): number {
  const span = SEED_DEVIATION - SETTLED_DEVIATION;
  if (span <= 0) return 1;
  const t = Math.min(Math.max((deviation - SETTLED_DEVIATION) / span, 0), 1);
  return 1 + (PLACEMENT_BOOST_MAX - 1) * t;
}

export interface BoostedDelta {
  delta: number;
  capped: boolean;
}

export function boostedDelta(before: Glicko, after: Glicko): BoostedDelta {
  const raw = after.rating - before.rating;
  const boosted = raw * placementBoost(before.deviation);
  const capped = Math.abs(boosted) > MAX_BOOSTED_DELTA;
  const delta = Math.max(-MAX_BOOSTED_DELTA, Math.min(MAX_BOOSTED_DELTA, boosted));
  return { delta, capped };
}

export const NEUTRAL_OUTCOME = 0.5;
export function glickoStep(subject: Glicko, opponent: Glicko, outcome: number): Glicko {
  const result = glicko2(
    subject.rating,
    subject.deviation,
    subject.volatility,
    [[opponent.rating, opponent.deviation, outcome]],
    { tau: GLICKO_TAU },
  );
  return { rating: result.rating, deviation: result.rd, volatility: result.vol };
}

/** The seed rating a player starts at before their first attempt. */
export function seedRating(): Glicko {
  return { rating: SEED_RATING, deviation: SEED_DEVIATION, volatility: SEED_VOLATILITY };
}
