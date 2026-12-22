/** Where puzzle boards come from. */

import type { ColorGrid, Grid, Piece } from '@trainer/core';

export interface Candidate {
  board: Grid;
  colors: ColorGrid;
  /** The piece to place first (the puzzle's current piece). */
  currentPiece: Piece;
  /** The piece shown as next (the second ply's piece). */
  nextPiece: Piece;
  level: number;
  lines: number;
}

export interface BoardSource {
  next(): Promise<Candidate | null>;
}
