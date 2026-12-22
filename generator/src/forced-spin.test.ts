/** Checks the forced-spin constructor's contract. */

import { describe, expect, it } from 'vitest';

import {
  applyRestingPlacement,
  boardKey,
  isInputReachable,
  isResting,
  maneuver,
  type Piece,
  SPIN_TAG,
} from '@trainer/core';
import { cellCount } from '@trainer/core';

import { constructForcedSpin, FORCED_SPIN_PIECES } from './forced-spin.js';

describe('constructForcedSpin', () => {
  for (const piece of FORCED_SPIN_PIECES as Piece[]) {
    it(`${piece}: yields constructions, each a reachable line-clearing ${SPIN_TAG[piece]}`, () => {
      let found = 0;
      for (let i = 0; i < 400 && found < 5; i++) {
        const c = constructForcedSpin(piece);
        if (!c) continue;
        found++;

        expect(c.spinPiece).toBe(piece);
        expect(c.framing === 'spin-first' ? c.piece1 : c.piece2).toBe(piece);
        expect(c.tag).toBe(SPIN_TAG[piece]);

        const spinBoard =
          c.framing === 'spin-first' ? c.board : applyRestingPlacement(c.board, c.piece1, c.p1);
        const spin = c.framing === 'spin-first' ? c.p1 : c.p2;

        expect(isResting(spinBoard, piece, spin.rotation, spin.row, spin.col)).toBe(true);

        // The maneuver is a spin (rotation at depth), not a tuck or hard drop.
        expect(maneuver(spinBoard, piece, spin)).toBe('spin');

        // The spin is reachable under the play app's descending-spin input model.
        expect(isInputReachable(spinBoard, piece, spin)).toBe(true);

        // It clears at least two lines (the forced double).
        const after = applyRestingPlacement(spinBoard, piece, spin);
        const clears = (cellCount(spinBoard) + 4 - cellCount(after)) / 10;
        expect(clears).toBeGreaterThanOrEqual(2);

        const board1 = applyRestingPlacement(c.board, c.piece1, c.p1);
        expect(boardKey(board1)).toBe(c.p1_key);
        expect(boardKey(applyRestingPlacement(board1, c.piece2, c.p2))).toBe(c.full_key);
      }
      expect(found, `expected forced ${piece}-spins to be constructible`).toBeGreaterThanOrEqual(5);
    });
  }

  it('only spinnable forced-spin pieces are offered (S/Z excluded — their line maneuver is a tuck)', () => {
    expect(FORCED_SPIN_PIECES).toEqual(['T', 'J', 'L']);
    expect(constructForcedSpin('S')).toBeNull();
    expect(constructForcedSpin('Z')).toBeNull();
    expect(constructForcedSpin('O')).toBeNull();
    expect(constructForcedSpin('I')).toBeNull();
  });
});
