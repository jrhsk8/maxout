/** Checks the pilot's ROM-space board rules against @trainer/core's. */

import { describe, expect, it } from 'vitest';

import { applyPlacement, fitsAt, type Grid, PIECES } from '@trainer/core';
import { toCorePlacement } from '@trainer/game';

import {
  afterHardDrop,
  type Cells,
  cellsToGrid,
  COLS,
  PIECE_ORIENTATIONS,
  restRow,
  ROWS,
} from './board-judgment.js';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random mid-height stack (max height 12, some holes, never a full row). */
function randomCells(rand: () => number): Cells {
  const cells = new Uint8Array(200);
  for (let c = 0; c < COLS; c++) {
    const height = Math.floor(rand() * 13);
    for (let r = ROWS - height; r < ROWS; r++) {
      // 85% fill leaves holes and guarantees no row is completely full.
      if (rand() < 0.85) cells[r * COLS + c] = 1;
    }
  }
  return cells;
}

function flat(grid: Grid): number[] {
  return grid.flatMap((row) => row.map((cell) => (cell ? 1 : 0)));
}

describe('board-judgment vs @trainer/core parity', () => {
  it('every hard drop locks and clears to the identical board through both rule sets', () => {
    const rand = mulberry32(0xc0ffee);
    let compared = 0;
    for (let trial = 0; trial < 25; trial++) {
      const cells = randomCells(rand);
      const grid = cellsToGrid(cells);
      for (const piece of PIECES) {
        for (const orient of PIECE_ORIENTATIONS[piece]) {
          for (let x = -2; x < COLS + 2; x++) {
            const rest = restRow(cells, orient, x);
            const romResult = afterHardDrop(cells, orient, x);
            const { rotation, col } = toCorePlacement(orient, 0, x);
            if (rest === null) {
              // The ROM side cannot enter; core must agree the drop is illegal.
              expect(romResult).toBeNull();
              expect(() => applyPlacement(grid, piece, { rotation, col })).toThrow();
              continue;
            }
            // The rest row must be the resting fit in core coordinates too.
            const core = toCorePlacement(orient, rest, x);
            expect(fitsAt(grid, piece, core.rotation, core.row, core.col)).toBe(true);
            const coreResult = applyPlacement(grid, piece, { rotation, col });
            expect(
              flat(coreResult),
              `piece ${piece} orient ${orient} x ${x} trial ${trial}`,
            ).toEqual([...romResult!]);
            compared++;
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(3000);
  });
});
