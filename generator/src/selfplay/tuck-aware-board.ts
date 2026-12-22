/** Builds deterministic self-play boards while preserving engine-recommended tucks. */
import {
  applyPlacement,
  cellCount,
  clearFullRows,
  emptyBoard,
  type Grid,
  type Piece,
  PIECES,
} from '@trainer/core';

import type { RandomSource } from '../banks/rand.js';
import type { StackRabbitClient } from '../engine/index.js';
import { ROLL_SPEED_TIMELINE } from '../pipeline/combo.js';
import { CANONICAL_LEVEL, CANONICAL_LINES } from '../pipeline/constants.js';
import { enumerateLegalMoves, toHardDropPlacement } from './self-play.js';

function randomPiece(random: RandomSource): Piece {
  return PIECES[Math.floor(random() * PIECES.length)]!;
}

export async function buildTuckAwareBoard(
  engine: StackRabbitClient,
  random: RandomSource,
): Promise<Grid> {
  const depth = 6 + Math.floor(random() * 19);
  const noiseRate = 0.08;
  let board = emptyBoard();

  for (let index = 0; index < depth; index++) {
    const current = randomPiece(random);
    const next = randomPiece(random);
    if (random() >= noiseRate) {
      try {
        const move = await engine.getBestMove({
          board,
          currentPiece: current,
          nextPiece: next,
          level: CANONICAL_LEVEL,
          lines: CANONICAL_LINES,
          inputFrameTimeline: ROLL_SPEED_TIMELINE,
        });
        if (move) {
          const placement = toHardDropPlacement(board, current, move.board);
          let nextBoard: Grid;
          if (placement) {
            try {
              nextBoard = applyPlacement(board, current, placement);
            } catch {
              nextBoard = clearFullRows(move.board);
            }
          } else {
            nextBoard = clearFullRows(move.board);
          }
          if ((cellCount(nextBoard) - cellCount(board) - 4) % 10 !== 0) break;
          board = nextBoard;
          continue;
        }
      } catch {
        // A failed self-play hint falls through to the deterministic legal move.
      }
    }

    const moves = enumerateLegalMoves(board, current);
    if (moves.length === 0) break;
    const move = moves[Math.floor(random() * moves.length)]!;
    try {
      board = applyPlacement(board, current, move);
    } catch {
      break;
    }
  }
  return board;
}
