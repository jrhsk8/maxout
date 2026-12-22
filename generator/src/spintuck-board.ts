/**
 * Constructive spintuck board source. A piece descends the entry column and must rotate at the last
 * second to sweep under the lip into the pocket, a spintuck.
 */

import {
  applyRestingPlacement,
  boardMetrics,
  emptyBoard,
  type Grid,
  inputReachableRestingPlacements,
  isSpintuck,
  type Piece,
  PIECES,
  type RestingPlacement,
} from '@trainer/core';

import { randInt as R, type RandomSource, shuffle } from './banks/rand.js';

export function constructSpintuckBoard(random: RandomSource = Math.random): Grid {
  for (let attempt = 0; attempt < 20; attempt++) {
    const b = emptyBoard();
    const pw = 2 + R(3, random); // pocket width 2..4 (the bar sweeps under the lip)
    const depth = 1 + R(3, random); // pocket depth 1..3 rows of buried holes
    const pr = 6 + R(10, random); // top hole row 6..15
    const p = 1 + R(3, random); // pocket left column 1..3 (room for wall left, entry+stair right)
    const wallRise = R(4, random);
    const roofRow = pr - 1;
    const floorRow = pr + depth;
    const ec = p + pw;
    if (floorRow > 18 || ec > 7 || roofRow - wallRise < 2) continue;

    // The wall that holds up the roof.
    for (let c = 0; c < p; c++) for (let r = roofRow - wallRise; r <= 19; r++) b[r][c] = 1;
    for (let c = p; c < p + pw; c++) b[roofRow][c] = 1;
    // Pocket floor + everything below (the holes are rows pr..floorRow-1).
    for (let c = p; c < p + pw; c++) for (let r = floorRow; r <= 19; r++) b[r][c] = 1;
    // The column the piece comes down.
    for (let r = floorRow; r <= 19; r++) b[r][ec] = 1;
    let top = floorRow;
    for (let c = ec + 1; c < 9; c++) {
      top = Math.max(2, top - R(3, random));
      for (let r = top; r <= 19; r++) b[r][c] = 1;
    }
    return b;
  }
  return emptyBoard();
}

/** Prefer ones that dig out a hole, because the engine likes those best. */
export function findSpintuck(
  b: Grid,
  random: RandomSource = Math.random,
): { piece: Piece; placement: RestingPlacement; dig: boolean } | null {
  const h0 = boardMetrics(b).holes;
  let fallback: { piece: Piece; placement: RestingPlacement; dig: boolean } | null = null;
  for (const piece of shuffle(PIECES, random)) {
    for (const pl of inputReachableRestingPlacements(b, piece)) {
      if (!isSpintuck(b, piece, pl)) continue;
      const dig = boardMetrics(applyRestingPlacement(b, piece, pl)).holes < h0;
      if (dig) return { piece, placement: pl, dig };
      if (!fallback) fallback = { piece, placement: pl, dig };
    }
  }
  return fallback;
}
