/**
 * Checks the board-shape naturalness predicates: floatingCellCount's per-cell overhang tally,
 * hasFloatingIsland's grounded-vs-island 4-connected flood fill, and isNaturalBoard's island veto
 * plus overhang cap.
 */
import { describe, expect, it } from 'vitest';

import {
  emptyBoard,
  floatingCellCount,
  type Grid,
  hasFloatingIsland,
  isNaturalBoard,
} from './index.js';

describe('hasFloatingIsland', () => {
  it('does not flag a grounded overhang: an overhang connected to the floor through the stack', () => {
    const grid = emptyBoard();
    // A two-cell tower in column 0 reaches the floor.
    grid[19][0] = 1;
    grid[18][0] = 1;
    grid[18][1] = 1;
    expect(hasFloatingIsland(grid)).toBe(false);
  });

  it('flags a genuinely disconnected floating block', () => {
    const grid = emptyBoard();
    grid[5][5] = 1;
    expect(hasFloatingIsland(grid)).toBe(true);
  });

  it('treats a lone filled cell at the bottom row as grounded', () => {
    const grid = emptyBoard();
    grid[19][4] = 1;
    expect(hasFloatingIsland(grid)).toBe(false);
  });
});

describe('floatingCellCount', () => {
  it('is 0 for an empty board', () => {
    expect(floatingCellCount(emptyBoard())).toBe(0);
  });

  it('counts each filled cell that has an empty cell directly below it', () => {
    const grid = emptyBoard();
    grid[19][0] = 1; // floor cell: no row below it to check, never an overhang
    grid[18][1] = 1; // overhang: (19,1) is empty
    grid[15][5] = 1; // overhang: (16,5) is empty
    expect(floatingCellCount(grid)).toBe(2);
  });

  it('does not count cells in a solid stack with no overhangs', () => {
    const grid = emptyBoard();
    grid[19][0] = 1;
    grid[18][0] = 1;
    grid[17][0] = 1;
    expect(floatingCellCount(grid)).toBe(0);
  });
});

describe('isNaturalBoard', () => {
  // Row 18 filled solid across all ten columns, row 19 filled everywhere except `gapColumns`.
  function boardWithOverhangs(gapColumns: number[]): Grid {
    const grid = emptyBoard();
    for (let c = 0; c < 10; c++) {
      grid[18][c] = 1;
      if (!gapColumns.includes(c)) grid[19][c] = 1;
    }
    return grid;
  }

  it('passes at the default overhang cap (4)', () => {
    const grid = boardWithOverhangs([0, 2, 5, 8]);
    expect(floatingCellCount(grid)).toBe(4);
    expect(hasFloatingIsland(grid)).toBe(false);
    expect(isNaturalBoard(grid)).toBe(true);
  });

  it('fails one overhang over the default cap (5)', () => {
    const grid = boardWithOverhangs([0, 2, 5, 8, 9]);
    expect(floatingCellCount(grid)).toBe(5);
    expect(hasFloatingIsland(grid)).toBe(false);
    expect(isNaturalBoard(grid)).toBe(false);
  });
});
