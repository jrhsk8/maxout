/**
 * Checks near-duplicate rejection: same piece pair plus a starting board within the Hamming
 * threshold reads as a duplicate, and either a different piece pair or a board past the threshold
 * does not.
 */

import { describe, expect, it } from 'vitest';

import { emptyBoard, type Grid } from '@trainer/core';

import { type BankKey, boardHamming, createDedupIndex, isNearDuplicate } from './dedup.js';
import { DEFAULT_GENERATION_CONFIG } from './generate.js';

describe('boardHamming', () => {
  it('counts differing cells', () => {
    const a = emptyBoard();
    const b = emptyBoard();
    expect(boardHamming(a, b)).toBe(0);
    b[19][0] = 1;
    b[19][1] = 1;
    expect(boardHamming(a, b)).toBe(2);
  });
});

describe('isNearDuplicate', () => {
  const board = () => emptyBoard();

  it('rejects a same-pieces board within the Hamming threshold', () => {
    const nearly = board();
    nearly[19][0] = 1;
    const key: BankKey = { piece1: 'O', piece2: 'T', board: nearly };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: board() }];
    expect(isNearDuplicate(key, existing, 4)).toBe(true);
  });

  it('does not reject when the piece pair differs', () => {
    const key: BankKey = { piece1: 'I', piece2: 'T', board: board() };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: board() }];
    expect(isNearDuplicate(key, existing, 4)).toBe(false);
  });

  it('does not reject when the board is farther than the threshold', () => {
    const far = board();
    for (let c = 0; c < 6; c++) far[19][c] = 1; // 6 differing cells > 4
    const key: BankKey = { piece1: 'O', piece2: 'T', board: far };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: board() }];
    expect(isNearDuplicate(key, existing, 4)).toBe(false);
  });

  it('the default config rejects a Hamming-5 same-pair twin', () => {
    const nearly = board();
    for (let c = 0; c < 5; c++) nearly[19][c] = 1; // 5 differing cells
    const key: BankKey = { piece1: 'O', piece2: 'J', board: nearly };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'J', board: board() }];
    expect(isNearDuplicate(key, existing, DEFAULT_GENERATION_CONFIG.dedupMaxHamming)).toBe(true);
  });
});

describe('answer-window dedup', () => {
  // A stack filling the bottom six rows with a 2x2 pocket carved at rows 16-17, columns 4-5.
  const seat: Array<[number, number]> = [
    [16, 4],
    [16, 5],
    [17, 4],
    [17, 5],
  ];
  const pocketBoard = (): Grid => {
    const b = emptyBoard();
    for (let r = 14; r < 20; r++) for (let c = 0; c < 10; c++) b[r][c] = 1;
    for (const [r, c] of seat) b[r][c] = 0;
    return b;
  };
  const withRightTower = (): Grid => {
    const b = pocketBoard();
    for (let r = 10; r < 14; r++) for (const c of [8, 9]) b[r][c] = 1;
    return b;
  };
  const withLeftTower = (): Grid => {
    const b = pocketBoard();
    for (let r = 10; r < 14; r++) for (const c of [0, 1]) b[r][c] = 1;
    return b;
  };

  it('rejects the same seat with the same neighbourhood under different scenery', () => {
    const key: BankKey = { piece1: 'O', piece2: 'T', board: withLeftTower(), seat };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: withRightTower(), seat }];
    expect(isNearDuplicate(key, existing, 4)).toBe(true);
  });

  it('tolerates small differences inside the window, same as the board rule', () => {
    const nearly = withLeftTower();
    nearly[14][2] = 0;
    nearly[14][3] = 0; // 2 differing cells inside the window, 16 outside
    const key: BankKey = { piece1: 'O', piece2: 'T', board: nearly, seat };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: withRightTower(), seat }];
    expect(isNearDuplicate(key, existing, 4)).toBe(true);
  });

  it('does not reject when the neighbourhood differs past the threshold', () => {
    const different = withRightTower();
    for (const c of [2, 3, 6, 7]) different[14][c] = 0;
    different[15][2] = 0; // 5 differing cells inside the window > 4
    const key: BankKey = { piece1: 'O', piece2: 'T', board: different, seat };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: withRightTower(), seat }];
    expect(isNearDuplicate(key, existing, 4)).toBe(false);
  });

  it('does not reject when the seats differ', () => {
    const shifted: Array<[number, number]> = seat.map(([r, c]) => [r, c + 1]);
    const shiftedBoard = (): Grid => {
      const b = emptyBoard();
      for (let r = 14; r < 20; r++) for (let c = 0; c < 10; c++) b[r][c] = 1;
      for (const [r, c] of shifted) b[r][c] = 0;
      return b;
    };
    const key: BankKey = { piece1: 'O', piece2: 'T', board: shiftedBoard(), seat: shifted };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: withRightTower(), seat }];
    expect(isNearDuplicate(key, existing, 4)).toBe(false);
  });

  it('rejects across a different SECOND piece: the seat, not the follow-up, is the puzzle', () => {
    const key: BankKey = { piece1: 'O', piece2: 'L', board: withLeftTower(), seat };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: withRightTower(), seat }];
    expect(isNearDuplicate(key, existing, 4)).toBe(true);
  });

  it('rejects a maneuver-second clone of a maneuver-first pocket via seatPiece', () => {
    const key: BankKey = {
      piece1: 'J',
      piece2: 'O',
      board: withLeftTower(),
      seat,
      seatPiece: 'O',
    };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: withRightTower(), seat }];
    expect(isNearDuplicate(key, existing, 4)).toBe(true);
  });

  it('does not reject across a different FIRST piece even with matching cells', () => {
    // S and Z can seat in mirrored spots with the same cells only in theory.
    const key: BankKey = { piece1: 'S', piece2: 'T', board: withRightTower(), seat };
    const existing: BankKey[] = [{ piece1: 'Z', piece2: 'T', board: withRightTower(), seat }];
    expect(isNearDuplicate(key, existing, 4)).toBe(false);
  });

  it('falls back to the whole-board rule when a seat is missing', () => {
    const key: BankKey = { piece1: 'O', piece2: 'T', board: withLeftTower() };
    const existing: BankKey[] = [{ piece1: 'O', piece2: 'T', board: withRightTower(), seat }];
    expect(isNearDuplicate(key, existing, 4)).toBe(false);
  });

  it('applies through the bucketed dedup index too', () => {
    const index = createDedupIndex([{ piece1: 'O', piece2: 'T', board: withRightTower(), seat }]);
    expect(
      index.isNearDuplicate({ piece1: 'O', piece2: 'T', board: withLeftTower(), seat }, 4),
    ).toBe(true);
  });
});
