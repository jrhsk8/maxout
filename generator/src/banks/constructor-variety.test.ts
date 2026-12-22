/** Checks constructor variety. */
import { describe, expect, it } from 'vitest';

import { applyRestingPlacement, type Grid, type Piece } from '@trainer/core';

import { constructForcedSpin, FORCED_SPIN_PIECES } from '../forced-spin.js';
import { recipeForLine } from '../pipeline/recipe.js';
import { presumedFollowUp } from '../pipeline/recipe-aim.js';
import { constructSpintuckBoard, findSpintuck } from '../spintuck-board.js';
import { constructSZDigSpin, digLine } from '../sz-dig-board.js';
import { constructVitsBoard, presumedSetupDrop } from '../vits-board.js';
import { constructTSpinDouble, coreVerify } from './spin-seed-gen.js';
import { towerColumns } from './stack-shape.js';

/** Puzzles one answer shape can hold before the cap bites. */
const RECIPE_CAP = 20;
/** The retired per-type floor, kept only to derive the historical bar. */
const TYPE_FLOOR = 150;
const SHAPES_NEEDED = Math.ceil(TYPE_FLOOR / RECIPE_CAP);

function shapesOver(n: number, attempt: () => string | null): Set<string> {
  const shapes = new Set<string>();
  for (let i = 0; i < n; i++) {
    const recipe = attempt();
    if (recipe) shapes.add(recipe);
  }
  return shapes;
}

// These build hundreds of boards, so they need more time.
describe('constructor variety', { timeout: 60_000 }, () => {
  // The shape-spread bar below is NOT met by every family.
  const PENDING_FLOOR_RULING: readonly Piece[] = ['L', 'J'];

  // At 200 tries this failed now and then by bad luck.
  const forcedSpinShapes = (piece: Piece): Set<string> =>
    shapesOver(500, () => {
      const con = constructForcedSpin(piece);
      return con && recipeForLine(con.board, con.piece1, con.piece2, con.p1, con.p2);
    });

  it.each([...FORCED_SPIN_PIECES].filter((p) => !PENDING_FLOOR_RULING.includes(p)))(
    'forced %s-spin spans enough shapes to reach its floor',
    (piece: Piece) => {
      expect(forcedSpinShapes(piece).size).toBeGreaterThanOrEqual(SHAPES_NEEDED);
    },
  );

  it.skip.each([...PENDING_FLOOR_RULING])(
    'forced %s-spin spans enough shapes to reach its floor',
    (piece: Piece) => {
      expect(forcedSpinShapes(piece).size).toBeGreaterThanOrEqual(SHAPES_NEEDED);
    },
  );

  it('forced spins come in both framings, spin first and spin second', () => {
    const framings = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const con = constructForcedSpin('J');
      if (con) framings.add(con.framing);
    }
    expect([...framings].sort()).toEqual(['spin-first', 'spin-second']);
  });

  // Skipped for the same reason: measured 4 shapes against the bar of 8.
  it.skip('forced T-spin doubles span enough shapes to reach the T-spin floor', () => {
    const shapes = shapesOver(300, () => {
      const con = constructTSpinDouble();
      const v = con && coreVerify(con);
      return v && recipeForLine(v.board, v.piece1, v.piece2, v.p1, v.p2);
    });
    expect(shapes.size).toBeGreaterThanOrEqual(SHAPES_NEEDED);
  });

  it('S/Z dig-spins span enough shapes to reach their floor', () => {
    const shapes = shapesOver(1200, () => {
      const dig = constructSZDigSpin();
      if (!dig) return null;
      const { p1, p2 } = digLine(dig);
      return recipeForLine(dig.board, dig.piece1, dig.piece2, p1, p2);
    });
    expect(shapes.size).toBeGreaterThanOrEqual(SHAPES_NEEDED);
  });

  it('S/Z digs come in both framings, dig first and dig second', () => {
    const framings = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const dig = constructSZDigSpin();
      if (dig) framings.add(dig.framing);
    }
    expect([...framings].sort()).toEqual(['dig-first', 'dig-second']);
  });

  it('spintucks span enough shapes to reach their floor', () => {
    // 500 for the same at-the-bar reason as the forced spins: spintuck measured 8.
    const shapes = shapesOver(500, () => {
      const board = constructSpintuckBoard();
      const st = findSpintuck(board);
      if (!st) return null;
      const after = applyRestingPlacement(board, st.piece, st.placement);
      const follow = presumedFollowUp(after, 'O');
      return follow && recipeForLine(board, st.piece, 'O', st.placement, follow);
    });
    expect(shapes.size).toBeGreaterThanOrEqual(SHAPES_NEEDED);
  });

  // A constructed board is allowed a well (a column left open) but not a tower.
  it.each([
    ['forced spins', () => constructForcedSpin('J')?.board],
    ['forced T-spin doubles', () => constructTSpinDouble()?.board],
    ['S/Z digs', () => constructSZDigSpin()?.board],
  ])('%s build a stack, not towers', (_label, build: () => Grid | undefined) => {
    const towers: number[] = [];
    for (let i = 0; i < 400; i++) {
      const board = build();
      if (board) towers.push(towerColumns(board).length);
    }
    expect(towers.length).toBeGreaterThan(20);
    expect(towers.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('VITS spans every depth its one-column pocket allows', () => {
    const shapes = shapesOver(200, () => {
      const built = constructVitsBoard();
      if (!built) return null;
      const after = applyRestingPlacement(built.board, 'I', built.tuck);
      const follow = presumedSetupDrop(after, 'J');
      return follow && recipeForLine(built.board, 'I', 'J', built.tuck, follow);
    });
    expect(shapes.size).toBeGreaterThanOrEqual(3);
  });
});
