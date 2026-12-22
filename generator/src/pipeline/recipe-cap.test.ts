/** Checks the limit on puzzles that share a kind of answer. */

import { describe, expect, it } from 'vitest';

import { boardMetrics, comboOutcomeKey, emptyBoard, encodeBoard, type Line } from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { DEFAULT_GENERATION_CONFIG } from './generate.js';
import { recipeForEntry } from './recipe.js';
import { filterByRecipeCap } from './recipe-cap.js';

describe('the limit on puzzles with the same kind of answer', () => {
  function cappedPuzzle(): NewPuzzle {
    const board = emptyBoard();
    for (let r = 16; r < 20; r++) for (let c = 0; c < 9; c++) board[r][c] = 1;
    const line: Line = [
      { rotation: 0, col: 8 },
      { rotation: 0, col: 0 },
    ];
    const key = comboOutcomeKey(board, 'O', 'O', line);
    return {
      board: encodeBoard(board),
      piece1: 'O',
      piece2: 'O',
      optimalLine: line,
      optimalMetrics: boardMetrics(board),
      combos: {
        entries: [{ rot1: 0, col1: 8, rot2: 0, col2: 0, score: 100, boardKey: key }],
        total: 1,
      },
    };
  }

  const cap = DEFAULT_GENERATION_CONFIG.recipeCap!;
  const puzzle = cappedPuzzle();
  const recipe = recipeForEntry(
    (() => {
      const board = emptyBoard();
      for (let r = 16; r < 20; r++) for (let c = 0; c < 9; c++) board[r][c] = 1;
      return board;
    })(),
    'O',
    'O',
    puzzle.combos!.entries[0],
  )!;

  it('leaves one out when the bank is full of them', () => {
    const bank = Array<string>(cap).fill(recipe);
    expect(filterByRecipeCap([cappedPuzzle()], bank)).toEqual([]);
    expect(bank).toHaveLength(cap);
  });

  it('counts the ones it keeps', () => {
    const bank = Array<string>(cap - 1).fill(recipe);
    expect(filterByRecipeCap([cappedPuzzle(), cappedPuzzle()], bank)).toHaveLength(1);
    expect(bank).toHaveLength(cap);
  });
});
