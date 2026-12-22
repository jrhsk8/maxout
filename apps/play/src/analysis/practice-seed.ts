/**
 * The gate for "practice this exact seed": decides whether a captured console game's extracted
 * placements are trustworthy enough to recover its Gym seed.
 */

import type { Piece } from '@trainer/core';

import type { ExtractedPlacement } from './extract.js';

/** Fewer pieces than this could match more than one seed. */
export const MIN_SEED_PIECES = 15;

/** Null when we aren't sure enough of the pieces. */
export function observedPiecesForSeed(placements: ExtractedPlacement[]): Piece[] | null {
  if (placements.length === 0 || placements[0].gapBefore) return null;
  const clean: Piece[] = [];
  for (const p of placements) {
    if (p.gapBefore) break;
    clean.push(p.piece);
  }
  return clean.length >= MIN_SEED_PIECES ? clean : null;
}
