/** Checks the geometric pre-filter's hole and bumpiness thresholds against synthetic boards. */

import { describe, expect, it } from 'vitest';

import { COLS, emptyBoard, type Grid, ROWS } from '@trainer/core';

import { passesGeometricPrefilter } from './filters.js';

/** A board with `n` covered holes in column 0 (a filled cell over an empty one). */
function boardWithHoles(n: number): Grid {
  const board = emptyBoard();
  for (let i = 0; i < n; i++) {
    const row = ROWS - 1 - i * 2;
    board[row - 1][0] = 1;
    board[row][0] = 0;
  }
  return board;
}

describe('passesGeometricPrefilter', () => {
  it('keeps a clean, flat board', () => {
    expect(passesGeometricPrefilter(emptyBoard(), 4, 32)).toBe(true);
  });

  it('rejects a board with more holes than allowed', () => {
    const board = boardWithHoles(6);
    expect(passesGeometricPrefilter(board, 4, 1000)).toBe(false);
  });

  it('keeps a board within the hole allowance', () => {
    const board = boardWithHoles(2);
    expect(passesGeometricPrefilter(board, 4, 1000)).toBe(true);
  });

  it('rejects an excessively bumpy board', () => {
    const board = emptyBoard();
    for (let r = 0; r < ROWS; r++) board[r][0] = 1;
    expect(passesGeometricPrefilter(board, 1000, 5)).toBe(false);
  });

  it('keeps a gently uneven board', () => {
    const board = emptyBoard();
    for (let c = 0; c < COLS; c++) board[ROWS - 1][c] = 1;
    expect(passesGeometricPrefilter(board, 4, 32)).toBe(true);
  });
});
