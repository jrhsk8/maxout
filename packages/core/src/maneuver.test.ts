/**
 * Checks the O doubletuck detector: an O tuck resting with BOTH of its columns under a roof is
 * flagged; a one-shift O tuck and a plain hard drop are not.
 */
import { describe, expect, it } from 'vitest';

import { emptyBoard, type Grid } from './board.js';
import { isODoubletuck, maneuver } from './maneuver.js';
import type { RestingPlacement } from './placement.js';

function fillRows(g: Grid, r0: number, r1: number, cols: number[]): Grid {
  for (let r = r0; r <= r1; r++) for (const c of cols) g[r]![c] = 1;
  return g;
}

/** A roof at row 9 over cols 0-2 with floor below it: the offender- shape. */
function roofBoard(): Grid {
  let g = emptyBoard();
  g = fillRows(g, 9, 9, [0, 1, 2]);
  g = fillRows(g, 12, 19, [0, 1, 2, 3]);
  return g;
}

describe('the O doubletuck detector', () => {
  it('flags an O resting fully under a roof (two shifts under the lip)', () => {
    const g = roofBoard();
    const p: RestingPlacement = { rotation: 0, row: 10, col: 0 };
    expect(maneuver(g, 'O', p)).toBe('tuck');
    expect(isODoubletuck(g, p)).toBe(true);
  });

  it('leaves a one-shift O tuck alone: only one column ends up covered', () => {
    const g = roofBoard();
    const p: RestingPlacement = { rotation: 0, row: 10, col: 2 };
    expect(maneuver(g, 'O', p)).toBe('tuck');
    expect(isODoubletuck(g, p)).toBe(false);
  });

  it('leaves a plain hard drop alone', () => {
    const g = roofBoard();
    const p: RestingPlacement = { rotation: 0, row: 18, col: 5 };
    expect(maneuver(g, 'O', p)).toBe('hard-drop');
    expect(isODoubletuck(g, p)).toBe(false);
  });
});
