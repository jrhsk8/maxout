/**
 * Checks the buried-pocket board rules the: a cavern never ships, while a single-column shaft is
 * not a cavern.
 */

import { describe, expect, it } from 'vitest';

import { emptyBoard, type Grid, pieceCells } from '@trainer/core';

import { constructBuried, hasCavern } from './buried-pocket.js';

const NO_SEAT: Array<[number, number]> = [];

/** A floor slab rows 15-19 with the given cells emptied out. */
function slabWithout(holes: Array<[number, number]>): Grid {
  const b = emptyBoard();
  for (let r = 15; r < 20; r++) for (let c = 0; c < 10; c++) b[r][c] = 1;
  for (const [r, c] of holes) b[r][c] = 0;
  return b;
}

describe('hasCavern', () => {
  it('flags a roofed 2x2 chamber', () => {
    const board = slabWithout([
      [17, 3],
      [17, 4],
      [18, 3],
      [18, 4],
    ]);
    expect(hasCavern(board, NO_SEAT)).toBe(true);
  });

  it('does not flag a single-column 3-shaft: that is the shaft rule, not a cavern', () => {
    const board = slabWithout([
      [16, 5],
      [17, 5],
      [18, 5],
    ]);
    expect(hasCavern(board, NO_SEAT)).toBe(false);
  });

  it('does not flag scattered single holes', () => {
    const board = slabWithout([
      [18, 1],
      [18, 4],
      [18, 8],
    ]);
    expect(hasCavern(board, NO_SEAT)).toBe(false);
  });

  it('ignores the seat: the answer fills that chamber', () => {
    const holes: Array<[number, number]> = [
      [17, 3],
      [17, 4],
      [18, 3],
      [18, 4],
    ];
    expect(hasCavern(slabWithout(holes), holes)).toBe(false);
  });
});

describe('constructBuried honors the cavern ban', { timeout: 60_000 }, () => {
  it('no built board carries a cavern beyond its own seat', () => {
    let built = 0;
    let attempts = 0;
    while (built < 25 && attempts < 200_000) {
      attempts++;
      const pocket = constructBuried('T');
      if (!pocket) continue;
      built++;
      const seat = pieceCells(
        pocket.piece,
        pocket.placement.rotation,
        pocket.placement.row,
        pocket.placement.col,
      );
      expect(hasCavern(pocket.board, seat)).toBe(false);
    }
    expect(built).toBeGreaterThan(0);
  });
});
