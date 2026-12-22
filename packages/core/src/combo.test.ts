/**
 * Checks combo-threshold grading: score-vs-rank verdicts from a stored combo table, and matching an
 * attempt by its resulting-board key rather than its placement tuple.
 */
import { describe, expect, it } from 'vitest';

import { emptyBoard } from './board.js';
import { comboOutcomeKey, CORRECT_SCORE_THRESHOLD, gradeCombo } from './combo.js';
import type { ComboTable, Line } from './index.js';
import { applyRestingPlacement, boardKey } from './placement.js';

const table: ComboTable = {
  entries: [
    { rot1: 0, col1: 3, rot2: 2, col2: 6, score: 100, boardKey: 'outcome-rank-1' }, // rank 1
    { rot1: 0, col1: 3, rot2: 0, col2: 6, score: 97, boardKey: 'outcome-rank-2' }, // rank 2 (at the 97 boundary)
    { rot1: 1, col1: 0, rot2: 0, col2: 4, score: 80, boardKey: 'outcome-rank-3' }, // rank 3 (ranked but weak)
  ],
  total: 27,
};

describe('gradeCombo — combo-threshold grading', () => {
  it('grades the rank-1 combo correct with score 100 and rank 1', () => {
    const result = gradeCombo(table, 'outcome-rank-1');
    expect(result).toEqual({ correct: true, score: 100, rank: 1, total: 27, ranked: true });
  });

  it('counts a combo at the >=97 boundary as correct', () => {
    const result = gradeCombo(table, 'outcome-rank-2');
    expect(result.correct).toBe(true);
    expect(result.score).toBe(97);
    expect(result.rank).toBe(2);
    expect(result.ranked).toBe(true);
  });

  it('counts a ranked but sub-97 combo as incorrect, still reporting its rank', () => {
    const result = gradeCombo(table, 'outcome-rank-3');
    expect(result).toEqual({ correct: false, score: 80, rank: 3, total: 27, ranked: true });
  });

  it('rounds a 96.9+ score up to 97 and grades it correct', () => {
    // From a real puzzle. A line that scored 96.92 failed by 0.08, and the same cells scored 100 on
    // its twin.
    const hairline: ComboTable = {
      entries: [{ rot1: 0, col1: 1, rot2: 1, col2: 7, score: 96.92455125, boardKey: 'hairline' }],
      total: 848,
    };
    const result = gradeCombo(hairline, 'hairline');
    expect(result.correct).toBe(true);
    expect(result.score).toBe(97);
  });

  it('does not round a score below 96.9 — the miss stays a miss', () => {
    const below: ComboTable = {
      entries: [{ rot1: 0, col1: 1, rot2: 1, col2: 7, score: 96.89, boardKey: 'below' }],
      total: 10,
    };
    const result = gradeCombo(below, 'below');
    expect(result.correct).toBe(false);
    expect(result.score).toBe(96.89);
  });

  it('reports a combo beyond the stored top-K as "too low to rank"', () => {
    const result = gradeCombo(table, 'outcome-not-stored');
    expect(result).toEqual({ correct: false, score: null, rank: null, total: 27, ranked: false });
  });

  it('exposes a correct-score threshold of 97', () => {
    expect(CORRECT_SCORE_THRESHOLD).toBe(97);
  });

  it('does not short-circuit on a weak first placement — it grades the whole combo', () => {
    const weakFirstButGoodCombo: ComboTable = {
      entries: [{ rot1: 3, col1: 9, rot2: 0, col2: 0, score: 97, boardKey: 'weak-first-outcome' }],
      total: 5,
    };
    const result = gradeCombo(weakFirstButGoodCombo, 'weak-first-outcome');
    expect(result.correct).toBe(true);
    expect(result.rank).toBe(1);
  });

  it('never matches an entry missing its boardKey — fails safe as too-low-to-rank', () => {
    const keyless: ComboTable = {
      entries: [{ rot1: 0, col1: 3, rot2: 2, col2: 6, score: 100 }],
      total: 4,
    };
    const result = gradeCombo(keyless, 'any-outcome');
    expect(result.ranked).toBe(false);
    expect(result.correct).toBe(false);
  });
});

describe('gradeCombo — outcome-by-resulting-board matching', () => {
  // S has two distinct orientations, so rotation indices 1 and 3 land the same cells.
  const empty = emptyBoard();
  const stored: Line = [
    { rotation: 1, col: 0 },
    { rotation: 0, col: 4 },
  ];
  const storedKey = comboOutcomeKey(empty, 'S', 'O', stored);
  const v2Table: ComboTable = {
    entries: [{ rot1: 1, col1: 0, rot2: 0, col2: 4, score: 100, boardKey: storedKey }],
    total: 9,
  };

  it('matches an attempt by its resulting cells, not the placement tuple', () => {
    // The player encodes the S with rotation 3.
    const aliased: Line = [
      { rotation: 3, col: 0 },
      { rotation: 0, col: 4 },
    ];
    const key = comboOutcomeKey(empty, 'S', 'O', aliased);
    expect(key).toBe(storedKey);
    const result = gradeCombo(v2Table, key);
    expect(result).toEqual({ correct: true, score: 100, rank: 1, total: 9, ranked: true });
  });

  it('grades two encodings that land the same cells identically', () => {
    const byTuple = gradeCombo(v2Table, comboOutcomeKey(empty, 'S', 'O', stored));
    const byAlias = gradeCombo(
      v2Table,
      comboOutcomeKey(empty, 'S', 'O', [
        { rotation: 3, col: 0 },
        { rotation: 0, col: 4 },
      ]),
    );
    expect(byAlias).toEqual(byTuple);
  });

  it('does NOT match by a coincidental tuple when the cells differ', () => {
    const result = gradeCombo(v2Table, 'a-different-resulting-board');
    expect(result).toEqual({ correct: false, score: null, rank: null, total: 9, ranked: false });
  });

  it('matches a tuck combo by its resulting-board key', () => {
    // A ledge across cols 4..7 at row 10.
    const ledge = emptyBoard();
    for (let c = 4; c <= 7; c++) ledge[10][c] = 1;
    const after1 = applyRestingPlacement(ledge, 'O', { rotation: 0, row: 18, col: 0 });
    const tucked = applyRestingPlacement(after1, 'I', { rotation: 1, row: 16, col: 4 });
    const tuckKey = boardKey(tucked);

    const tuckTable: ComboTable = {
      entries: [{ rot1: 0, col1: 0, rot2: 1, col2: 4, score: 100, boardKey: tuckKey }],
      total: 12,
    };
    const result = gradeCombo(tuckTable, tuckKey);
    expect(result).toEqual({ correct: true, score: 100, rank: 1, total: 12, ranked: true });
  });
});

describe('comboOutcomeKey', () => {
  it('is the board key of the board after both placements are applied', () => {
    const empty = emptyBoard();
    const after1 = applyRestingPlacement(empty, 'O', { rotation: 0, row: 18, col: 0 });
    const after2 = applyRestingPlacement(after1, 'O', { rotation: 0, row: 18, col: 2 });
    const line: Line = [
      { rotation: 0, col: 0 },
      { rotation: 0, col: 2 },
    ];
    expect(comboOutcomeKey(empty, 'O', 'O', line)).toBe(boardKey(after2));
  });
});
