/** Spots puzzles with a trap: the obvious answer looks fine and isn't. */

import {
  applyRestingPlacement,
  CORRECT_SCORE_THRESHOLD,
  type Grid,
  maneuver,
  type Piece,
} from '@trainer/core';

import type { ScoredCombo } from './combo.js';

export type HuntMarker = 'trap' | 'lookahead';

export function isTrapTable(
  board: Grid,
  piece1: Piece,
  piece2: Piece,
  ordered: readonly ScoredCombo[],
  scores: readonly number[],
): boolean {
  for (let i = 0; i < ordered.length; i++) {
    const combo = ordered[i];
    if (maneuver(board, piece1, combo.p1) !== 'hard-drop') continue;
    const board1 = applyRestingPlacement(board, piece1, combo.p1);
    if (maneuver(board1, piece2, combo.p2) !== 'hard-drop') continue;
    return scores[i] < CORRECT_SCORE_THRESHOLD;
  }
  return true;
}
