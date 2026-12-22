/** Constructive VITS (Vertical I Tuck Setup) board source. */

import {
  applyRestingPlacement,
  boardMetrics,
  emptyBoard,
  enumerateResting,
  type Grid,
  isBuildableStartBoard,
  maneuver,
  ORIENTATIONS,
  type Piece,
  pieceCells,
  type RestingPlacement,
} from '@trainer/core';

import { randInt, type RandomSource } from './banks/rand.js';

export const VERTICAL_I = ORIENTATIONS.I.length - 1;

/** The pocket column: column 9, left of the preserved well. */
export const POCKET_COL = 8;

/** The preserved tetris well: column 10, per the right-well canon. */
export const WELL_COL = 9;

export interface VitsBoard {
  board: Grid;
  tuck: RestingPlacement;
  /** Filled rows under the pocket, 0 to 3. */
  floor: number;
}

export function constructVitsBoard(random: RandomSource = Math.random): VitsBoard | null {
  const b = emptyBoard();
  const floor = randInt(4, random); // rows of stack under the pocket, lifting it 0..3 rows
  const pocketTop = 16 - floor;
  const lipRow = pocketTop - 1;
  const h: number[] = [];
  // The left side has to reach the overhang, or it would be floating.
  for (let c = 0; c < POCKET_COL; c++) {
    const tilt = Math.round((7 - c) / 3); // +2 at the left edge down to 0 at column 8
    h[c] = Math.min(16, 20 - lipRow + tilt + randInt(5, random));
  }
  // Every piece adds 4 cells, so a real board always has an even number.
  if ((h.reduce((a, x) => a + x, 0) + floor + 1) % 2 !== 0) h[0] = h[0] > 5 ? h[0] - 1 : h[0] + 1;
  for (let c = 0; c < POCKET_COL; c++) for (let r = 20 - h[c]; r < 20; r++) b[r][c] = 1;
  for (let r = 20 - floor; r < 20; r++) b[r][POCKET_COL] = 1;
  b[lipRow][POCKET_COL] = 1; // The lip covers the pocket, anchored to column 8.
  // Leave the pocket and the well empty.
  if (!isBuildableStartBoard(b)) return null;

  const tuck = enumerateResting(b, 'I').find(
    (p) => p.rotation === VERTICAL_I && p.col === POCKET_COL && p.row === pocketTop,
  );
  if (!tuck) return null;
  return { board: b, tuck, floor };
}

/** Where a player would put the first piece without covering the well. */
export function presumedSetupDrop(board: Grid, piece: Piece): RestingPlacement | null {
  const clearOfWell = (p: RestingPlacement): boolean =>
    pieceCells(piece, p.rotation, p.row, p.col).every(([, c]) => c < WELL_COL);
  let best: RestingPlacement | null = null;
  let bestScore = Infinity;
  for (const placement of enumerateResting(board, piece)) {
    if (!clearOfWell(placement) || maneuver(board, piece, placement) !== 'hard-drop') continue;
    const metrics = boardMetrics(applyRestingPlacement(board, piece, placement));
    const score = metrics.holes * 100 + metrics.maxHeight * 3 + metrics.bumpiness;
    if (score < bestScore) {
      bestScore = score;
      best = placement;
    }
  }
  return best;
}
