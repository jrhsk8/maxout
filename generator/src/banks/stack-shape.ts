/**
 * Shapes the stack around a pocket so it looks like a real game, with no lone bars sticking up.
 */

import { COLS, type Grid, ROWS, WELL_DEPTH } from '@trainer/core';

import { pick, type RandomSource } from './rand.js';

export interface StackShapeOptions {
  stackCols: readonly number[];
  flanks: readonly number[];
  depth: number;
  /**
   * Leaves a column open next to the answer, if the stack is high enough for it to look like a
   * well.
   */
  well: boolean;
  spread?: number;
  random?: RandomSource;
}

/** Mostly flat, sometimes one up or down, and once in a while two. */
const STEPS: readonly number[] = [0, 0, 0, 1, -1, 1, -1, 2, -2];

export function solidHeights(grid: Grid): number[] {
  return Array.from({ length: COLS }, (_, c) => {
    let height = 0;
    for (let r = ROWS - 1; r >= 0 && grid[r][c]; r--) height++;
    return height;
  });
}

/** A column this much higher than both neighbors doesn't happen in a real game. */
export function towerColumns(grid: Grid, minHeight = WELL_DEPTH): number[] {
  const heights = solidHeights(grid);
  const towers: number[] = [];
  for (let c = 0; c < heights.length; c++) {
    const neighbours: number[] = [];
    if (c > 0) neighbours.push(heights[c - 1]);
    if (c < heights.length - 1) neighbours.push(heights[c + 1]);
    if (neighbours.every((n) => heights[c] - n >= minHeight)) towers.push(c);
  }
  return towers;
}

export function stackShape(base: Grid, opts: StackShapeOptions): Map<number, number> | null {
  const anchor = opts.flanks[0];
  if (anchor === undefined) return null;
  const isStack = new Set(opts.stackCols);
  const spread = opts.spread ?? 1;
  const floor = solidHeights(base);
  const ceiling = floor[anchor] + opts.depth + spread;

  const surface = [...floor];
  for (const flank of opts.flanks) surface[flank] = floor[flank] + opts.depth;
  const drift = (from: number, c: number): number =>
    Math.max(floor[c], Math.min(ceiling, from + pick(STEPS, opts.random)));
  let level = surface[anchor];
  for (let c = anchor + 1; c < COLS; c++) {
    level = drift(level, c);
    if (isStack.has(c)) surface[c] = level;
    else level = Math.max(level, floor[c]);
  }
  level = surface[anchor];
  for (let c = anchor - 1; c >= 0; c--) {
    level = drift(level, c);
    if (isStack.has(c)) surface[c] = level;
    else level = Math.max(level, floor[c]);
  }

  const wellCol = opts.well ? pickWell(surface, floor, isStack, opts.flanks) : -1;

  for (let pass = 0; pass < 2; pass++) {
    for (let c = 0; c < COLS; c++) {
      if (!isStack.has(c) || c === wellCol) continue;
      const neighbours = [c - 1, c + 1].filter((n) => n >= 0 && n < COLS && n !== wellCol);
      if (!neighbours.length) continue;
      const tallest = Math.max(...neighbours.map((n) => surface[n]));
      surface[c] = Math.max(floor[c], Math.min(surface[c], tallest + WELL_DEPTH - 1));
    }
  }

  const rows = new Map<number, number>();
  for (const c of opts.stackCols)
    rows.set(c, c === wellCol ? 0 : Math.max(0, surface[c] - floor[c]));
  return rows;
}

function pickWell(
  surface: readonly number[],
  floor: readonly number[],
  isStack: ReadonlySet<number>,
  flanks: readonly number[],
): number {
  const well = COLS - 1;
  if (!isStack.has(well) || flanks.includes(well) || flanks.includes(well - 1)) return -1;
  return surface[well - 1] - floor[well] >= WELL_DEPTH ? well : -1;
}
