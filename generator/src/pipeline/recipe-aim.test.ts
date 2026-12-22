/** Checks the pre-sweep answer-shape aim. */
import { describe, expect, it } from 'vitest';

import { emptyBoard, type Grid } from '@trainer/core';

import { candidateRecipes, createRecipeAim, presumedFollowUp } from './recipe-aim.js';

const SPIN = 'hard-drop+spin|span3-depth2-roofed|clears';
const OTHER_SPIN = 'spin+hard-drop|span3-depth1-roofed|fills-well';
const STACKING = 'hard-drop+hard-drop|span2-depth0-open|keeps-well';

function bankOf(recipe: string, n: number): string[] {
  return Array.from({ length: n }, () => recipe);
}

describe('createRecipeAim', () => {
  it('turns away a shape the bank already holds to the cap', () => {
    const aim = createRecipeAim(bankOf(SPIN, 20), 20);
    expect(aim.hasRoom(SPIN)).toBe(false);
    expect(aim.headroom(SPIN)).toBe(0);
  });

  it('still wants a shape with slots left, and says how many', () => {
    const aim = createRecipeAim(bankOf(SPIN, 17), 20);
    expect(aim.hasRoom(SPIN)).toBe(true);
    expect(aim.headroom(SPIN)).toBe(3);
  });

  it('never turns away plain clean stacking, which the cap exempts', () => {
    const aim = createRecipeAim(bankOf(STACKING, 500), 20);
    expect(aim.hasRoom(STACKING)).toBe(true);
    expect(aim.headroom(STACKING)).toBe(Infinity);
  });

  it('closes the last slot as the run claims survivors', () => {
    const aim = createRecipeAim(bankOf(SPIN, 18), 20);
    aim.claim(SPIN);
    expect(aim.headroom(SPIN)).toBe(1);
    aim.claim(SPIN);
    expect(aim.hasRoom(SPIN)).toBe(false);
    expect(aim.hasRoom(OTHER_SPIN)).toBe(true);
  });

  it('counts a claimed survivor once when the insert tail appends it', () => {
    const bank = bankOf(SPIN, 18);
    const aim = createRecipeAim(bank, 20);
    aim.claim(SPIN);
    expect(aim.headroom(SPIN)).toBe(1);
    bank.push(SPIN);
    expect(aim.headroom(SPIN)).toBe(1);
  });

  it('counts inserts it never claimed, so a second generator on the same bank list lands', () => {
    const bank = bankOf(SPIN, 18);
    const aim = createRecipeAim(bank, 20);
    bank.push(SPIN, SPIN);
    expect(aim.hasRoom(SPIN)).toBe(false);
  });

  it('wants everything when the cap is off', () => {
    const aim = createRecipeAim(bankOf(SPIN, 999), null);
    expect(aim.hasRoom(SPIN)).toBe(true);
    expect(aim.headroom(SPIN)).toBe(Infinity);
  });
});

/** A canon right well: columns 1-9 filled four rows deep, column 10 open. */
function wellBoard(): Grid {
  const board = emptyBoard();
  for (let r = 16; r < 20; r++) for (let c = 0; c < 9; c++) board[r][c] = 1;
  return board;
}

describe('candidateRecipes', () => {
  const board = wellBoard();
  const pinned = { rotation: 0, row: 14, col: 0 };

  it('lists a shape for every square the free ply could take, not one guess', () => {
    const shapes = candidateRecipes(board, 'O', 'O', pinned);
    expect(shapes.length).toBeGreaterThan(1);
    expect(shapes.some((s) => s.endsWith('|fills-well'))).toBe(true);
    expect(shapes.some((s) => s.endsWith('|keeps-well'))).toBe(true);
  });

  it('names one shape when the constructor pinned both plies', () => {
    const shapes = candidateRecipes(board, 'O', 'O', pinned, {
      p2: { rotation: 0, row: 14, col: 4 },
    });
    expect(shapes).toHaveLength(1);
  });

  it('leaves out squares the family would never use', () => {
    const shapes = candidateRecipes(board, 'O', 'O', pinned, {
      allowFollowUp: (p) => p.col < 8, // never down the well
    });
    expect(shapes.some((s) => s.endsWith('|fills-well'))).toBe(false);
  });

  it('keeps a board whose likely square is full but whose other squares are not', () => {
    const shapes = candidateRecipes(board, 'O', 'O', pinned);
    const likely = presumedFollowUp(board, 'O');
    expect(likely).not.toBeNull();
    const spare = shapes[shapes.length - 1];
    const bank = shapes.filter((s) => s !== spare).flatMap((s) => bankOf(s, 20));
    const aim = createRecipeAim(bank, 20);
    expect(shapes.some((s) => aim.hasRoom(s))).toBe(true);
  });
});
