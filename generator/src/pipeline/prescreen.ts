/** A quick check that skips boards where the tuck or spin can't be the best answer. */

import { applyRestingPlacement, type Grid, type Piece, type RestingPlacement } from '@trainer/core';

import type { EngineMove, MoveQuery } from '../engine/client.js';
import { CANONICAL_LEVEL, CANONICAL_LINES } from './constants.js';

export interface PrescreenEngine {
  getBestMove(query: MoveQuery): Promise<EngineMove | null>;
}

export const PRESCREEN_MARGIN = 15;

/** Rating every answer is slow, so check first that the tuck is close to the normal move. */
export async function maneuverWorthSweeping(
  engine: PrescreenEngine,
  board: Grid,
  piece1: Piece,
  piece2: Piece,
  maneuverP1: RestingPlacement,
  timeline: string,
  margin = PRESCREEN_MARGIN,
): Promise<boolean> {
  const base = { level: CANONICAL_LEVEL, lines: CANONICAL_LINES, inputFrameTimeline: timeline };
  const conventional = await engine.getBestMove({
    board,
    currentPiece: piece1,
    nextPiece: piece2,
    ...base,
  });
  const board1 = applyRestingPlacement(board, piece1, maneuverP1);
  const followUp = await engine.getBestMove({
    board: board1,
    currentPiece: piece2,
    nextPiece: null,
    ...base,
  });
  if (!followUp) return false; // the second piece has nowhere to go
  if (!conventional) return true;
  return followUp.totalValue >= conventional.totalValue - margin;
}

export async function maneuverSweepRejection(
  engine: PrescreenEngine,
  board: Grid,
  piece1: Piece,
  piece2: Piece,
  maneuverP1: RestingPlacement,
  timeline: string,
): Promise<string | null> {
  return (await maneuverWorthSweeping(engine, board, piece1, piece2, maneuverP1, timeline))
    ? null
    : 'prescreen';
}
