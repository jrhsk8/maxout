/** Ranked ratings. */

import type { DataAccess, Glicko } from '@trainer/data';

import {
  boostedDelta,
  glickoStep,
  NEUTRAL_OUTCOME,
  seedRating,
  SETTLED_DEVIATION,
} from './glicko.js';

export function duelOutcome(myScore: number, opponentScore: number): number {
  if (myScore > opponentScore) return 1;
  if (myScore < opponentScore) return 0;
  return NEUTRAL_OUTCOME;
}

/** One side's new duel rating after a game. */
export interface DuelRatingUpdate {
  /** The player's new (boosted) duel rating. */
  after: Glicko;
  delta: number;
  /** They were still new, so the change was boosted. */
  placement: boolean;
  /** The change hit the limit for one game. */
  capped: boolean;
}

export function updateDuelRating(me: Glicko, opponent: Glicko, outcome: number): DuelRatingUpdate {
  const result = glickoStep(me, opponent, outcome);
  const { delta, capped } = boostedDelta(me, result);
  return {
    after: { ...result, rating: me.rating + delta },
    delta,
    placement: me.deviation > SETTLED_DEVIATION,
    capped,
  };
}

/** Where a player's ranked rating starts. */
export const seedDuelRating = seedRating;

export interface DuelRatingResult {
  before: number;
  after: number;
  delta: number;
  placement: boolean;
  capped: boolean;
}

export async function recordDuelRating(
  db: Pick<DataAccess, 'applyDuelRating'>,
  args: { matchId: string; userId: string; me: Glicko; opponent: Glicko; outcome: number },
): Promise<DuelRatingResult | null> {
  const update = updateDuelRating(args.me, args.opponent, args.outcome);
  try {
    await db.applyDuelRating(args.matchId, args.userId, update.after);
    return {
      before: args.me.rating,
      after: update.after.rating,
      delta: update.delta,
      placement: update.placement,
      capped: update.capped,
    };
  } catch (e) {
    // eslint-disable-next-line no-console -- the best-effort rating log: the caller shows the rating as pending and reconciliation retries the write.
    console.error('duel rating write failed:', e);
    return null;
  }
}

export async function myCurrentDuelRating(
  db: Pick<DataAccess, 'getDuelRating'>,
  userId: string,
  fallback: () => Glicko,
): Promise<Glicko> {
  const existing = await db.getDuelRating(userId);
  return existing
    ? { rating: existing.rating, deviation: existing.deviation, volatility: existing.volatility }
    : fallback();
}
