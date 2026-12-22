/**
 * Grades a tuck or spin the engine can't make itself, by comparing the board you ended up with to
 * the best one.
 */

import {
  type AnalysisEngine,
  type AnalysisQuery,
  continuationValue,
  type MoveRating,
  type TopMove,
} from './engine.js';
import { reconstructPlacementBoard } from './top-moves.js';

/** For moves the engine says it can't reach. Compares the board you left with the best one. */
export function maneuverRating(
  engine: AnalysisEngine,
  query: AnalysisQuery,
  topMoves: readonly TopMove[],
  boardAfter: ArrayLike<number>,
): MoveRating | null {
  const next = query.nextPiece;
  const best = topMoves[0];
  if (!next || !best) return null;
  const bestBoard = reconstructPlacementBoard(query.board, query.currentPiece, best.firstPlacement);
  if (!bestBoard) return null;

  try {
    const bestValue = continuationValue(
      engine,
      bestBoard,
      next,
      query.level,
      query.lines,
      query.timeline,
    );
    const playerValue = continuationValue(
      engine,
      boardAfter,
      next,
      query.level,
      query.lines,
      query.timeline,
    );
    if (bestValue === null || playerValue === null) return null;
    return { playerValue, bestValue };
  } catch {
    return null;
  }
}
