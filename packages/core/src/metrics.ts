/** Counts holes, bumps and height. */

import { COLS, type Grid, ROWS } from './board.js';

export interface BoardMetrics {
  /** Filled height of each of the `COLS` columns (0 = empty column). */
  columnHeights: number[];
  aggregateHeight: number;
  /** Tallest column (0 for an empty board). */
  maxHeight: number;
  bumpiness: number;
  /** Empty cells that have at least one filled cell somewhere above them. */
  holes: number;
}

export function columnHeights(grid: Grid): number[] {
  const heights = new Array<number>(COLS).fill(0);
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      if (grid[row][col]) {
        heights[col] = ROWS - row;
        break;
      }
    }
  }
  return heights;
}

export function bumpiness(grid: Grid, heights: readonly number[] = columnHeights(grid)): number {
  let total = 0;
  for (let col = 0; col < COLS - 1; col++) {
    total += Math.abs(heights[col] - heights[col + 1]);
  }
  return total;
}

export function holes(grid: Grid): number {
  let count = 0;
  for (let col = 0; col < COLS; col++) {
    let covered = false;
    for (let row = 0; row < ROWS; row++) {
      if (grid[row][col]) covered = true;
      else if (covered) count++;
    }
  }
  return count;
}

export function boardMetrics(grid: Grid): BoardMetrics {
  const heights = columnHeights(grid);
  return {
    columnHeights: heights,
    aggregateHeight: heights.reduce((sum, h) => sum + h, 0),
    maxHeight: Math.max(...heights),
    bumpiness: bumpiness(grid, heights),
    holes: holes(grid),
  };
}
