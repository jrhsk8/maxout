/** The one grade a move gets. The verdict and the coach both use it. */

import type { AnalysisEngine, AnalysisQuery, MoveRating, TopMove } from './engine.js';
import { matchPlayedMove } from './top-moves.js';

export const DEEP_PLAYOUTS = 49;

/** This close to the best move is a matter of taste, so don't search again. */
const CLOSE_ENOUGH = 10;

export function ratePlayedMove(
  engine: AnalysisEngine,
  query: AnalysisQuery,
  ranked: readonly TopMove[],
  boardAfter: ArrayLike<number>,
): MoveRating {
  const at = matchPlayedMove(ranked, query.board, boardAfter, query.currentPiece);
  const top = ranked[0]?.playoutScore ?? Number.NEGATIVE_INFINITY;
  const listed: MoveRating | null =
    at >= 0
      ? {
          playerValue: ranked[at].playoutScore,
          bestValue: top,
          breakdown: ranked[at].breakdown,
        }
      : null;
  if (listed && top - listed.playerValue < CLOSE_ENOUGH) return listed;

  let rated: MoveRating;
  try {
    rated = engine.rateMove({ ...query, playoutCount: DEEP_PLAYOUTS }, boardAfter, {
      explain: true,
    });
  } catch (err) {
    if (listed) return listed;
    throw err;
  }
  const playerValue = Math.max(rated.playerValue, listed?.playerValue ?? rated.playerValue);
  return { ...rated, playerValue, bestValue: Math.max(rated.bestValue, top, playerValue) };
}
