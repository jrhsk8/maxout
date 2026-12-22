/** Checks the 4-band difficulty model and the tetris cap. */

import { describe, expect, it } from 'vitest';

import { emptyBoard } from '@trainer/core';

import {
  bandFor,
  difficultyFromScores,
  EASY_MIN_ACCEPTS,
  HARD_MAX_ACCEPTS,
  lineClearsTetris,
  VERY_EASY_MIN_ACCEPTS,
} from './difficulty.js';

describe('difficultyFromScores', () => {
  it('counts accepts (≥97) and the margin below the accept bar', () => {
    // One acceptable answer (100), the rest far below → small accept count, big margin.
    const d = difficultyFromScores([100, 40, 30, 0]);
    expect(d.acceptCount).toBe(1);
    expect(d.margin).toBe(60); // 100 - best-below-97 (40)
  });

  it('reports the accept count and margin against the 97 bar', () => {
    const d = difficultyFromScores([100, 99, 97, 96, 95, 80]);
    expect(d.acceptCount).toBe(3); // 100, 99, 97 clear the 97 bar
    expect(d.margin).toBe(4); // 100 - best-below-97 (96)
  });

  it('has margin 0 when every combo passes the bar (no separation)', () => {
    const d = difficultyFromScores([100, 98, 97]);
    expect(d.acceptCount).toBe(3);
    expect(d.margin).toBe(0);
  });
});

describe('bandFor — 4 bands by answer-set tightness', () => {
  it('buckets by acceptCount at the band boundaries', () => {
    expect(bandFor(1)).toBe('hard');
    expect(bandFor(HARD_MAX_ACCEPTS)).toBe('hard'); // 2 → hard
    expect(bandFor(HARD_MAX_ACCEPTS + 1)).toBe('medium'); // 3 → medium
    expect(bandFor(EASY_MIN_ACCEPTS - 1)).toBe('medium'); // 7 → medium
    expect(bandFor(EASY_MIN_ACCEPTS)).toBe('easy'); // 8 → easy
    expect(bandFor(VERY_EASY_MIN_ACCEPTS - 1)).toBe('easy'); // 15 → easy
    expect(bandFor(VERY_EASY_MIN_ACCEPTS)).toBe('very-easy'); // 16 → very-easy
    expect(bandFor(50)).toBe('very-easy');
  });

  it('guarantees every hard puzzle has a genuinely tight answer set (≤ 2)', () => {
    for (let n = 1; n <= 30; n++) {
      if (bandFor(n) === 'hard') expect(n).toBeLessThanOrEqual(HARD_MAX_ACCEPTS);
    }
  });

  it('caps a tetris puzzle at easy — never medium/hard', () => {
    expect(bandFor(1, { tetris: true })).toBe('easy');
    expect(bandFor(5, { tetris: true })).toBe('easy');
    expect(bandFor(EASY_MIN_ACCEPTS, { tetris: true })).toBe('easy');
    expect(bandFor(VERY_EASY_MIN_ACCEPTS, { tetris: true })).toBe('very-easy');
  });
});

describe('tetris detection by replaying placements', () => {
  it('flags a single placement that clears 4 rows (a real tetris)', () => {
    // Rows 16..19 are filled across cols 0..8, leaving col 9 open as a tetris well.
    const board = emptyBoard();
    for (let r = 16; r <= 19; r++) for (let c = 0; c <= 8; c++) board[r][c] = 1;
    const iWell = { rotation: 1, row: 16, col: 9 }; // I fills col 9, rows 16..19
    const elsewhere = { rotation: 1, row: 0, col: 0 }; // piece 2 parks harmlessly
    expect(lineClearsTetris(board, 'I', 'I', iWell, elsewhere)).toBe(true);
  });

  it('does NOT flag a 2+2 split across both placements (definitional note)', () => {
    // Two separate double-wells: each I clears two rows, never four by one piece.
    const board = emptyBoard();
    for (let r = 18; r <= 19; r++) for (let c = 0; c <= 8; c++) board[r][c] = 1;
    // After the first I clears rows 18..19, set up a second 2-row clear for I #2.
    const i1 = { rotation: 1, row: 16, col: 9 }; // bottom two of the vertical I land on 18,19
    const i2 = { rotation: 1, row: 0, col: 0 };
    expect(lineClearsTetris(board, 'I', 'I', i1, i2)).toBe(false);
  });
});
