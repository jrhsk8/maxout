/** Splits the points a move lost into the parts that cost the most, like "Holes −50". */

import type { FactorBreakdown, MoveRating } from './engine.js';

/** Negative points cost you. Only the last line can give points back. */
export interface LossReason {
  /** The engine's factor name, `LOOKAHEAD_FACTOR`, or `REST_FACTOR`. */
  factor: string;
  pts: number;
}

/** Everything the engine doesn't break down. */
export const LOOKAHEAD_FACTOR = 'lookahead';

/** Everything smaller goes in one line, so it all adds up. */
export const REST_FACTOR = 'rest';

/** How many named parts a loss shows before the closing line. */
const MAX_NAMED = 3;

function sum(breakdown: FactorBreakdown): number {
  return Object.values(breakdown).reduce((a, b) => a + b, 0);
}

/** Biggest first, then one line for whatever is left over. */
export function lossReasons(verdict: MoveRating, best: FactorBreakdown | undefined): LossReason[] {
  const yours = verdict.breakdown;
  const loss = Math.round(verdict.bestValue - verdict.playerValue);
  if (!yours || !best || loss < 1) return [];
  if (Object.keys(yours).length === 0 || Object.keys(best).length === 0) return [];

  const mine: FactorBreakdown = { ...yours, [LOOKAHEAD_FACTOR]: verdict.playerValue - sum(yours) };
  const theirs: FactorBreakdown = { ...best, [LOOKAHEAD_FACTOR]: verdict.bestValue - sum(best) };
  const named = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])]
    .map((factor) => ({ factor, pts: Math.round((mine[factor] ?? 0) - (theirs[factor] ?? 0)) }))
    .filter((r) => r.pts <= -1)
    .sort((a, b) => a.pts - b.pts)
    .slice(0, MAX_NAMED);
  const rest = -loss - named.reduce((a, r) => a + r.pts, 0);
  return rest === 0 ? named : [...named, { factor: REST_FACTOR, pts: rest }];
}
