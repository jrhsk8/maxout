/**
 * Stands in for StackRabbit so the sample puzzles can be made with no engine installed. It only
 * looks at holes, height, bumpiness and whether the well is open, so never make real puzzles
 * with it.
 */

import {
  applyRestingPlacement,
  boardMetrics,
  cellCount,
  enumerateResting,
  type Grid,
} from '@trainer/core';

import type { EngineMove, MoveQuery, RateMoveResult } from '../engine/index.js';
import type { GeneratorEngine } from '../pipeline/index.js';

const WELL_COLUMN = 9;

/**
 * How good a board looks. Higher is better and 0 is an empty board. One hole costs more than the
 * pass margin, so an answer that covers a hole never passes.
 */
export function shapeValue(board: Grid): number {
  const m = boardMetrics(board);
  const tallStack = Math.max(0, m.maxHeight - 10);
  return -(
    0.2 * m.aggregateHeight +
    8 * m.holes +
    m.bumpiness +
    3 * tallStack +
    8 * m.columnHeights[WELL_COLUMN]
  );
}

/** How good the board looks after a piece lands, with a cost for burning and a reward for a tetris. */
export function moveValue(before: Grid, after: Grid): number {
  const cleared = Math.round((cellCount(before) + 4 - cellCount(after)) / 10);
  const burnCost = cleared === 4 ? -10 : 6 * cleared;
  return shapeValue(after) - burnCost;
}

function bestPlacement(query: MoveQuery): { board: Grid; value: number } | null {
  let best: { board: Grid; value: number } | null = null;
  for (const placement of enumerateResting(query.board, query.currentPiece)) {
    const board = applyRestingPlacement(query.board, query.currentPiece, placement);
    const value = moveValue(query.board, board);
    if (!best || value > best.value) best = { board, value };
  }
  return best;
}

/** Rotation and offsets of the best move stay 0, because the sample builder never reads them. */
export function createHeuristicEngine(): GeneratorEngine {
  return {
    async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
      const best = bestPlacement(query);
      return best ? { rotation: 0, x: 0, y: 0, board: best.board, totalValue: best.value } : null;
    },
    async rateMove(query: MoveQuery, playerBoardAfter: Grid): Promise<RateMoveResult> {
      const best = bestPlacement(query);
      const playerValue = moveValue(query.board, playerBoardAfter);
      return { playerValue, bestValue: best ? best.value : playerValue };
    },
  };
}
