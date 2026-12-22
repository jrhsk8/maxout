/** Turns a board into the flat list the engine and the drawing code want. */

import { COLS, type Grid, ROWS } from '@trainer/core';

/**
 * Flattens a board grid into the 200-cell row-major occupancy array (nonzero = filled) the analysis
 * engine and the shared board renderer both read.
 */
export function flattenGrid(board: Grid): Uint8Array {
  const out = new Uint8Array(ROWS * COLS);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) out[r * COLS + c] = board[r][c] ? 1 : 0;
  }
  return out;
}
