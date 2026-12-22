/** Gives a built board made-up colors so it can go through the same steps as a played one. */

import { cloneBoard, type ColorGrid, emptyColorGrid, type Grid, type Piece } from '@trainer/core';

import type { Candidate } from '../selfplay/board-source.js';
import { CANONICAL_LEVEL, CANONICAL_LINES } from './constants.js';

export function syntheticCandidate(board: Grid, piece1: Piece, piece2: Piece): Candidate {
  return {
    board: cloneBoard(board),
    colors: syntheticColors(board),
    currentPiece: piece1,
    nextPiece: piece2,
    level: CANONICAL_LEVEL,
    lines: CANONICAL_LINES,
  };
}

export function syntheticColors(board: Grid): ColorGrid {
  const colors = emptyColorGrid();
  for (let row = 0; row < board.length; row++) {
    for (let col = 0; col < board[row].length; col++) {
      if (board[row][col]) colors[row][col] = (((row * 7 + col * 3) % 3) + 1) as 1 | 2 | 3;
    }
  }
  return colors;
}
