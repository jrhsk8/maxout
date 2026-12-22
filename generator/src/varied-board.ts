/**
 * Diverse nearly-clean maneuver board source shared by production families so the right-well canon
 * is testable in isolation.
 */

import { emptyBoard, type Grid } from '@trainer/core';

import { randInt as R, type RandomSource } from './banks/rand.js';

/** Canon well columns, 0-indexed (glossary: columns 9, 10, 1-indexed). */
export const CANON_WELL_COLUMNS: readonly number[] = [8, 9];

export function variedBoard(random: RandomSource = Math.random): Grid {
  const b = emptyBoard();
  const base = 11 + R(6, random); // surface row 11..16; variety from height/roughness/pocket column.
  const rough = R(3, random);
  const h: number[] = [];
  for (let c = 0; c < 10; c++) {
    const tilt = Math.round((c - 4.5) * 0.3);
    h[c] = Math.max(4, Math.min(19, base + tilt + R(rough + 1, random) - R(rough + 1, random)));
  }
  for (let c = 0; c < 10; c++) for (let r = 19; r >= h[c]; r--) b[r][c] = 1;
  const np = 1 + R(3, random);
  for (let k = 0; k < np; k++) {
    // Taking the bigger of two random numbers puts it further right more often.
    const c = Math.max(R(10, random), R(10, random));
    const r = h[c] + R(3, random);
    if (r >= 0 && r <= 18) {
      b[r][c] = 0;
      if (R(2, random) && r + 1 <= 18) b[r + 1][c] = 0;
    }
  }
  if (R(2, random)) {
    const wc = CANON_WELL_COLUMNS[R(CANON_WELL_COLUMNS.length, random)];
    const d = 2 + R(4, random);
    for (let r = 19; r > Math.max(0, 19 - d); r--) b[r][wc] = 0;
  }
  return b;
}
