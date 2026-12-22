/** Rejects a puzzle if a longbar can't get into its well at DAS speed. */

import {
  applyRestingPlacement,
  enumerateResting,
  type Grid,
  ORIENTATIONS,
  type RestingPlacement,
  wellColumns,
} from '@trainer/core';

import { type ComboEngine, DAS_SPEED_TIMELINE, isEngineRefusal } from './combo.js';

const VERTICAL_I = ORIENTATIONS.I.length - 1;

/** The deepest resting vertical bar in `col`, or null when none fits. */
function deepestVerticalI(board: Grid, col: number): RestingPlacement | null {
  let deepest: RestingPlacement | null = null;
  for (const p of enumerateResting(board, 'I')) {
    if (p.rotation !== VERTICAL_I || p.col !== col) continue;
    if (!deepest || p.row > deepest.row) deepest = p;
  }
  return deepest;
}

/** Null when every well can be reached. */
export async function unreachableWellAtSpeed(
  engine: ComboEngine,
  board: Grid,
  level: number,
  lines: number,
): Promise<number | null> {
  for (const col of wellColumns(board)) {
    const bar = deepestVerticalI(board, col);
    if (!bar) return col;
    const after = applyRestingPlacement(board, 'I', bar);
    try {
      await engine.rateMove(
        {
          board,
          currentPiece: 'I',
          nextPiece: null,
          level,
          lines,
          inputFrameTimeline: DAS_SPEED_TIMELINE,
        },
        after,
      );
    } catch (error) {
      if (isEngineRefusal(error)) return col;
      throw error;
    }
  }
  return null;
}
