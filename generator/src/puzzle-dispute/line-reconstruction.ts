/** Rebuilds an answer from its two placements. */

import {
  applyRestingPlacement,
  boardKey,
  findRestingLine,
  type Grid,
  type Line,
  type Piece,
} from '@trainer/core';

import type { ScoredCombo } from '../pipeline/index.js';

export function comboForLine(
  board: Grid,
  pieces: { piece1: Piece; piece2: Piece },
  line: Line,
  targetKey?: string,
): ScoredCombo | null {
  const found = findRestingLine(board, pieces.piece1, pieces.piece2, line[0], line[1], targetKey);
  if (!found) return null;
  const board1 = applyRestingPlacement(board, pieces.piece1, found.p1);
  const board2 = applyRestingPlacement(board1, pieces.piece2, found.p2);
  return { p1: found.p1, p2: found.p2, board2, boardKey: boardKey(board2), value: 0 };
}
