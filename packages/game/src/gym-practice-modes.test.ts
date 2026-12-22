/**
 * Covers floor's fill and no-burns rule, drought's I-piece reroll, a t-spin setup's carved geometry
 * and success/miss, each garbage style, transition's line seeding and exact score add, low stack's
 * limit-row game over, crunch's walls and narrow-board line clears, b-type's garbage band and
 * 25-line win, the two tap drills, the two judgment drills, and replay determinism for every type.
 */

import { describe, expect, it } from 'vitest';

import type { Piece } from '@trainer/core';

import { transitionStartLines } from './bcd-counters.js';
import { createNesGame, type NesGame, replayNesGame } from './frame-engine.js';
import type { GymGameType, GymSetupsPreset } from './gym-game-type.js';
import { createModeRng } from './gym-mode-rng.js';
import { pacePosition } from './gym-pace.js';
import { gymPieceSequence } from './gym-rng.js';
import { parseGymSeed } from './gym-rng.js';
import { BUTTON, POINTS_TABLE } from './nes-tables.js';
import { ALL_BUT_COL0, boardRows, dasLeftAndDrop, run } from './test-support.js';

const SEED = 'CAFE01';
const ROWS = 20;
const COLS = 10;

function stepUntil(
  game: NesGame,
  pred: (s: ReturnType<NesGame['state']>) => boolean,
  buttons: number,
  maxFrames = 3000,
): void {
  for (let i = 0; i < maxFrames && !pred(game.state()); i++) game.advanceFrame(buttons);
}

function dropStraightAndSettle(game: NesGame): void {
  while (game.state().piece !== null && !game.state().gameOver) game.advanceFrame(BUTTON.DOWN);
  for (let i = 0; i < 60 && game.state().piece === null && !game.state().gameOver; i++) {
    game.advanceFrame(0);
  }
}

const filled = (b: Uint8Array): number => Array.from(b).filter((c) => c !== 0).length;

describe('floor', () => {
  it('fills the bottom `height` rows solid at game start (floor.rs: floor 4 leaves rows 0-15 empty, 16-19 filled)', () => {
    const game = createNesGame({ seed: SEED, gameType: { kind: 'floor', height: 4 } });
    const b = game.state().board;
    for (let row = 0; row < 16; row++) {
      for (let col = 0; col < COLS; col++) expect(b[row * COLS + col]).toBe(0);
    }
    for (let row = 16; row < 20; row++) {
      for (let col = 0; col < COLS; col++) expect(b[row * COLS + col]).not.toBe(0);
    }
  });

  it('height 0 draws no floor but denies even a real tetris clear (floor.rs test_floor0)', () => {
    const game = createNesGame({
      seed: SEED,
      gameType: { kind: 'floor', height: 0 },
      board: boardRows([16, 17, 18, 19], ALL_BUT_COL0),
    });
    dasLeftAndDrop(game, true);
    run(game, 10);
    expect(game.state().lines).toBe(0);
    // The stack stays exactly as dropped: no burns at all, tetrises included.
    const b = game.state().board;
    for (const row of [16, 17, 18, 19]) {
      for (const col of ALL_BUT_COL0) expect(b[row * COLS + col]).not.toBe(0);
    }
  });

  it('a row above the floor still clears; the floor rows below it never do', () => {
    // Floor height 1: only row 19 is floor.
    const game = createNesGame({
      seed: SEED,
      gameType: { kind: 'floor', height: 1 },
      board: boardRows([18], ALL_BUT_COL0),
    });
    dasLeftAndDrop(game, true); // vertical I into the col-0 well; rests on the floor at row 18
    let waited = 0;
    while (game.state().piece === null && waited++ < 60) game.advanceFrame(0);
    expect(game.state().lines).toBe(1); // row 18 cleared normally
    const b = game.state().board;
    for (let col = 0; col < COLS; col++) expect(b[19 * COLS + col]).not.toBe(0);
  });

  it('a floor row inside a lock-check window never reports complete, even though it is already solid', () => {
    // Floor height 1 (row 19 solid).
    const game = createNesGame({ seed: SEED, gameType: { kind: 'floor', height: 1 } });
    while (game.state().piece !== null) game.advanceFrame(BUTTON.DOWN);
    run(game, 40);
    expect(game.state().lines).toBe(0);
    const b = game.state().board;
    for (let col = 0; col < COLS; col++) expect(b[19 * COLS + col]).not.toBe(0);
  });
});

describe('drought', () => {
  function seedFor(i: number): string {
    return ((0x100000 + i * 104729) & 0xffffff).toString(16).padStart(6, '0').toUpperCase();
  }

  function collectSpawns(seed: string, gameType?: GymGameType, maxFrames = 4000): Piece[] {
    const game = createNesGame({ seed, gameType });
    const seq: Piece[] = [];
    let lastSpawnCount = 0;
    for (let i = 0; i < maxFrames; i++) {
      const s = game.state();
      if (s.gameOver) break;
      if (s.spawnCount !== lastSpawnCount && s.sprite) {
        seq.push(s.sprite.piece);
        lastSpawnCount = s.spawnCount;
      }
      game.advanceFrame(BUTTON.DOWN);
    }
    return seq;
  }

  it('modifier 0 is a no-op: the piece sequence matches the plain seeded stream exactly', () => {
    for (let i = 0; i < 5; i++) {
      const seed = seedFor(i);
      const seq = collectSpawns(seed, { kind: 'drought', modifier: 0 });
      expect(seq.length).toBeGreaterThan(5);
      expect(seq).toEqual(gymPieceSequence(seed, seq.length));
    }
  });

  it('modifier 18 yields zero I pieces across a few hundred spawns over many seeds', () => {
    const all: Piece[] = [];
    for (let i = 0; i < 25; i++) {
      all.push(...collectSpawns(seedFor(i), { kind: 'drought', modifier: 18 }));
    }
    expect(all.length).toBeGreaterThan(200);
    expect(all.filter((p) => p === 'I')).toHaveLength(0);
  });

  it('is deterministic: the same seed and modifier always yields the same sequence', () => {
    const gameType: GymGameType = { kind: 'drought', modifier: 9 };
    expect(collectSpawns(SEED, gameType)).toEqual(collectSpawns(SEED, gameType));
  });
});

describe('t-spins', () => {
  // This seed's first setup matches the one in Gym's source.
  const TSPIN_SEED = '00000D';

  it('the setup geometry matches the tspins.rs fixture board exactly', () => {
    const game = createNesGame({ seed: TSPIN_SEED, gameType: { kind: 'tspins' } });
    const b = game.state().board;
    const rowStr = (row: number): string =>
      Array.from({ length: COLS }, (_, col) => (b[row * COLS + col] === 0 ? ' ' : '#')).join('');
    expect(rowStr(16)).toBe('######  ##');
    expect(rowStr(17)).toBe('#####   ##');
    expect(rowStr(18)).toBe('###### ###');
    expect(rowStr(19)).toBe('##########');
  });

  it('a successful t-spin scores a fixed 2-line clear without touching lines, then a fresh setup follows', () => {
    const game = createNesGame({ seed: TSPIN_SEED, gameType: { kind: 'tspins' } });
    game.advanceFrame(BUTTON.B); // T down -> T right (ROTATION_TABLE[2][0])
    game.advanceFrame(BUTTON.RIGHT); // x: 5 -> 6
    stepUntil(game, (s) => s.piece?.y === 17, BUTTON.DOWN);
    game.advanceFrame(BUTTON.A); // T right -> T down: exactly fills the notch
    run(game, 2);
    const s = game.state();
    expect(s.score).toBe((18 + 1) * POINTS_TABLE[2]);
    expect(s.lines).toBe(0);
    expect(s.level).toBe(18);
    const spawnCountAfterSuccess = s.spawnCount;
    run(game, 10);
    expect(game.state().spawnCount).toBe(spawnCountAfterSuccess);
    const b = game.state().board;
    const gapCount = (row: number): number =>
      Array.from({ length: COLS }, (_, col) => b[row * COLS + col]).filter((c) => c === 0).length;
    expect(gapCount(16) + gapCount(17) + gapCount(18)).toBeGreaterThan(0);
  });

  const notchLeftColumn = (b: Uint8Array): number => {
    let min = COLS;
    for (let row = ROWS - 6; row < ROWS; row++) {
      let filledInRow = 0;
      let emptyInRow = 0;
      for (let col = 0; col < COLS; col++) {
        if (b[row * COLS + col] === 0) emptyInRow++;
        else filledInRow++;
      }
      if (filledInRow > 0 && emptyInRow > 0) {
        for (let col = 0; col < COLS; col++) {
          if (b[row * COLS + col] === 0 && col < min) min = col;
        }
      }
    }
    return min;
  };

  it('a far notch never lets misdropped Ts stack up and top the game out', () => {
    let seed: string | null = null;
    for (let s = 1; s <= 4095 && seed === null; s++) {
      const candidate = s.toString(16).padStart(6, '0');
      const probe = createNesGame({ seed: candidate, gameType: { kind: 'tspins' } });
      if (notchLeftColumn(probe.state().board) <= 2) seed = candidate;
    }
    expect(seed).not.toBeNull();
    const game = createNesGame({ seed: seed!, gameType: { kind: 'tspins' } });
    for (let drop = 0; drop < 40; drop++) {
      while (game.state().piece !== null && !game.state().gameOver) game.advanceFrame(BUTTON.DOWN);
      run(game, 8);
      expect(game.state().gameOver).toBe(false);
      // The top fourteen rows sit above the tallest possible setup, so nothing should ever rest
      // there.
      const b = game.state().board;
      for (let i = 0; i < 14 * COLS; i++) expect(b[i]).toBe(0);
    }
  });

  it('a misdropped T disappears on the next repaint, leaving the setup pristine', () => {
    const game = createNesGame({ seed: TSPIN_SEED, gameType: { kind: 'tspins' } });
    // Drop the T straight down without steering it into the notch.
    while (game.state().piece !== null) game.advanceFrame(BUTTON.DOWN);
    run(game, 20);
    expect(game.state().score).toBeLessThan(POINTS_TABLE[2]);
    const b = game.state().board;
    for (const [row, col] of [
      [16, 6],
      [16, 7],
      [17, 5],
      [17, 6],
      [17, 7],
      [18, 6],
    ]) {
      expect(b[row * COLS + col]).toBe(0);
    }
  });
});

describe('garbage', () => {
  it('style 0 (Always Tetris Ready): a fixed right well, refilled from the four bottom rows', () => {
    const board = new Uint8Array(ROWS * COLS);
    for (const row of [16, 17, 18]) {
      for (let col = 0; col < 9; col++) board[row * COLS + col] = 1;
    }
    for (let col = 0; col < 9; col++) if (col !== 3) board[19 * COLS + col] = 1; // row 19 has a gap at col 3
    const game = createNesGame({ seed: SEED, board, gameType: { kind: 'garbage', style: 0 } });
    dropStraightAndSettle(game);
    const b = game.state().board;
    // Only row 19 wasn't ready: the whole board shifts up by one row.
    expect(b[18 * COLS + 3]).toBe(0); // row 19's old gap, now at row 18
    expect(b[18 * COLS + 0]).not.toBe(0);
    for (let col = 0; col < 9; col++) expect(b[19 * COLS + col]).not.toBe(0);
    expect(b[19 * COLS + 9]).toBe(0);
  });

  it('style 1 (Normal): feeds only while the stack stays short of row 13', () => {
    const board = new Uint8Array(ROWS * COLS);
    board[0] = 1;
    const game = createNesGame({ seed: SEED, board, gameType: { kind: 'garbage', style: 1 } });
    const before = filled(game.state().board);
    dropStraightAndSettle(game);
    const after = filled(game.state().board);
    expect((after - before) % 9).not.toBe(0); // a garbage row always adds a multiple of 9; a bare piece doesn't
  });

  it('style 1 (Normal): an open board feeds a 0-3 row drop with the predicted hole', () => {
    const seedBytes = parseGymSeed(SEED);
    const predicted = createModeRng(seedBytes);
    const expectedHole = predicted.next0to9();
    const expectedRows = predicted.next0to9() & 3;

    const reference = createNesGame({ seed: SEED });
    dropStraightAndSettle(reference);
    const withGarbage = createNesGame({ seed: SEED, gameType: { kind: 'garbage', style: 1 } });
    dropStraightAndSettle(withGarbage);

    const refCount = filled(reference.state().board);
    const gotCount = filled(withGarbage.state().board);
    expect(gotCount - refCount).toBe(9 * expectedRows);
    if (expectedRows > 0) {
      const b = withGarbage.state().board;
      for (let col = 0; col < COLS; col++) {
        expect(b[19 * COLS + col]).toBe(col === expectedHole ? 0 : 3);
      }
    }
  });

  it("style 2 (Smart): the hole tracks the bottom row's existing gap", () => {
    const board = new Uint8Array(ROWS * COLS);
    for (const col of [3, 4, 5, 6]) board[15 * COLS + col] = 1;
    for (let col = 0; col < COLS; col++) if (col !== 5) board[19 * COLS + col] = 1;

    const seedBytes = parseGymSeed(SEED);
    const predicted = createModeRng(seedBytes);
    const expectedRows = predicted.next0to9() & 3;

    const game = createNesGame({ seed: SEED, board, gameType: { kind: 'garbage', style: 2 } });
    dropStraightAndSettle(game);
    if (expectedRows > 0) {
      const b = game.state().board;
      for (let col = 0; col < COLS; col++) expect(b[19 * COLS + col]).toBe(col === 5 ? 0 : 3);
    }
  });

  it('style 3 (Hard): adds exactly one garbage row every other piece', () => {
    function dropTwice(gameType?: GymGameType): NesGame {
      const game = createNesGame({ seed: SEED, gameType });
      dropStraightAndSettle(game);
      dropStraightAndSettle(game);
      return game;
    }
    const reference = dropTwice(undefined);
    const withGarbage = dropTwice({ kind: 'garbage', style: 3 });
    expect(filled(withGarbage.state().board) - filled(reference.state().board)).toBe(9);
  });
});

describe('transition', () => {
  it('seeds the line counter ten lines before the transition, matching the ROM search', () => {
    for (const startLevel of [0, 9, 15, 18, 19]) {
      const game = createNesGame({
        seed: SEED,
        startLevel,
        gameType: { kind: 'transition', modifier: 0 },
      });
      expect(game.state().lines).toBe(transitionStartLines(startLevel));
      expect(game.state().level).toBe(startLevel);
    }
    // 18 goes up at 130 and 19 at 140, so these start ten lines before.
    expect(transitionStartLines(18)).toBe(120);
    expect(transitionStartLines(19)).toBe(130);
  });

  it('adds the modifier straight to the score at modifier x 100000', () => {
    for (const modifier of [0, 1, 5, 15]) {
      const game = createNesGame({
        seed: SEED,
        startLevel: 18,
        gameType: { kind: 'transition', modifier },
      });
      expect(game.state().score).toBe(modifier * 100000);
    }
    // Gym's own suggestion for practicing maxouts.
    const maxoutTrainer = createNesGame({
      seed: SEED,
      startLevel: 18,
      gameType: { kind: 'transition', modifier: 5 },
    });
    expect(maxoutTrainer.state().score).toBe(500000);
    expect(maxoutTrainer.state().lines).toBe(120);
  });

  it('modifier 16 is the SXTOKL case: no head start, and the level steps up every ten lines', () => {
    const game = createNesGame({
      seed: SEED,
      startLevel: 18,
      lines: 9,
      gameType: { kind: 'transition', modifier: 16 },
      board: boardRows([19], ALL_BUT_COL0),
    });
    expect(game.state().score).toBe(0);
    expect(game.state().lines).toBe(9);
    dasLeftAndDrop(game, true);
    stepUntil(game, (s) => s.lines >= 10, 0, 120);
    expect(game.state().lines).toBe(10);
    expect(game.state().level).toBe(19);

    // The same clear on an ordinary level 18 game leaves the level at 18.
    const plain = createNesGame({
      seed: SEED,
      startLevel: 18,
      lines: 9,
      board: boardRows([19], ALL_BUT_COL0),
    });
    dasLeftAndDrop(plain, true);
    stepUntil(plain, (s) => s.lines >= 10, 0, 120);
    expect(plain.state().level).toBe(18);
  });
});

describe('low stack', () => {
  it('modifier 0 ends the game the moment a block lands in the bottom row', () => {
    const game = createNesGame({ seed: SEED, gameType: { kind: 'lowstack', modifier: 0 } });
    dropStraightAndSettle(game);
    expect(game.state().gameOver).toBe(true);
    expect(game.state().endReason).toBe('lowstack');
  });

  it('the limit line sits at row 19 minus the modifier: a lock at it ends the game, a lock below does not', () => {
    // Modifier 5: the limit is row 14.
    const atLine = createNesGame({
      seed: SEED,
      gameType: { kind: 'lowstack', modifier: 5 },
      board: boardRows([15, 16, 17, 18, 19], ALL_BUT_COL0),
    });
    dropStraightAndSettle(atLine);
    expect(atLine.state().gameOver).toBe(true);
    expect(atLine.state().endReason).toBe('lowstack');

    const belowLine = createNesGame({
      seed: SEED,
      gameType: { kind: 'lowstack', modifier: 5 },
      board: boardRows([16, 17, 18, 19], ALL_BUT_COL0),
    });
    dropStraightAndSettle(belowLine);
    expect(belowLine.state().gameOver).toBe(false);
  });
});

describe('crunch', () => {
  it('fills the side walls per the packed modifier (modifier 6: 1 left, 2 right)', () => {
    // 6 = (1 << 2) | 2: one column off the left wall, two off the right.
    const game = createNesGame({ seed: SEED, gameType: { kind: 'crunch', modifier: 6 } });
    const b = game.state().board;
    for (let row = 0; row < ROWS; row++) {
      expect(b[row * COLS + 0]).not.toBe(0);
      expect(b[row * COLS + 8]).not.toBe(0);
      expect(b[row * COLS + 9]).not.toBe(0);
      expect(b[row * COLS + 3]).toBe(0);
    }
  });

  it('modifier 0 removes no columns and modifier 15 walls off three each side', () => {
    const open = createNesGame({ seed: SEED, gameType: { kind: 'crunch', modifier: 0 } });
    expect(filled(open.state().board)).toBe(0);

    const tight = createNesGame({ seed: SEED, gameType: { kind: 'crunch', modifier: 15 } });
    const b = tight.state().board;
    for (let row = 0; row < ROWS; row++) {
      for (const col of [0, 1, 2, 7, 8, 9]) expect(b[row * COLS + col]).not.toBe(0);
      for (const col of [3, 4, 5, 6]) expect(b[row * COLS + col]).toBe(0);
    }
  });

  it('a line clears once the narrowed middle is filled, and the walls stay full height after', () => {
    const board = new Uint8Array(ROWS * COLS);
    for (const col of [3, 4, 5, 6, 7]) board[19 * COLS + col] = 1;
    const game = createNesGame({ seed: SEED, gameType: { kind: 'crunch', modifier: 10 }, board });
    dasLeftAndDrop(game, true);
    let waited = 0;
    while (game.state().piece === null && waited++ < 60) game.advanceFrame(0);
    expect(game.state().lines).toBe(1);
    const b = game.state().board;
    for (let row = 0; row < ROWS; row++) {
      for (const col of [0, 1, 8, 9]) expect(b[row * COLS + col]).not.toBe(0);
    }
  });
});

describe('b-type', () => {
  it("lays a garbage band of the height's row count with a guaranteed hole per row", () => {
    // Height 3 selects 8 garbage rows, banded at rows 12-19; rows above stay empty.
    const game = createNesGame({ seed: SEED, gameType: { kind: 'btype', height: 3 } });
    const b = game.state().board;
    expect(game.state().lines).toBe(25); // 25 lines to clear, counted down
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < COLS; col++) expect(b[row * COLS + col]).toBe(0);
    }
    let bandFilled = 0;
    for (let row = 12; row < 20; row++) {
      let empties = 0;
      for (let col = 0; col < COLS; col++) {
        if (b[row * COLS + col] === 0) empties++;
        else bandFilled++;
      }
      expect(empties).toBeGreaterThan(0);
    }
    expect(bandFilled).toBeGreaterThan(0); // the band is not all empty
  });

  it('counts the goal down and ends as a win the moment it reaches zero', () => {
    // Start one tetris short, over an empty board, with rows 16-19 pre-filled bar column 0.
    const game = createNesGame({
      seed: SEED,
      lines: 4,
      gameType: { kind: 'btype', height: 0 },
      board: boardRows([16, 17, 18, 19], ALL_BUT_COL0),
    });
    expect(game.state().lines).toBe(4);
    dasLeftAndDrop(game, true);
    stepUntil(game, (s) => s.gameOver, 0, 120);
    expect(game.state().lines).toBe(0);
    expect(game.state().gameOver).toBe(true);
    expect(game.state().endReason).toBe('won');
  });
});

describe('taps ((quick)tap)', () => {
  function towerColumn(b: Uint8Array, col: number): number {
    let n = 0;
    for (let row = 0; row < ROWS; row++) if (b[row * COLS + col] !== 0) n++;
    return n;
  }

  it('modifier 0 draws no tower: the board starts empty', () => {
    const game = createNesGame({ seed: SEED, gameType: { kind: 'qtap', modifier: 0 } });
    expect(filled(game.state().board)).toBe(0);
  });

  it('modifier 1 to 16 stacks a one-wide tower up column 1, leaving the left wall column open', () => {
    // Modifier 1: a single block at the bottom of column 1.
    const one = createNesGame({ seed: SEED, gameType: { kind: 'qtap', modifier: 1 } });
    const b1 = one.state().board;
    expect(b1[19 * COLS + 1]).not.toBe(0);
    expect(b1[18 * COLS + 1]).toBe(0);
    expect(filled(b1)).toBe(1);
    for (let row = 0; row < ROWS; row++) expect(b1[row * COLS + 0]).toBe(0);

    // Modifier 16: a 16-high tower up column 1 (rows 4 to 19).
    const full = createNesGame({ seed: SEED, gameType: { kind: 'qtap', modifier: 16 } });
    const b16 = full.state().board;
    expect(towerColumn(b16, 1)).toBe(16);
    for (let row = 4; row < ROWS; row++) expect(b16[row * COLS + 1]).not.toBe(0);
    expect(b16[3 * COLS + 1]).toBe(0);
    for (let row = 0; row < ROWS; row++) expect(b16[row * COLS + 0]).toBe(0);
  });

  it('modifier 17 to 32 stacks the tower up column 8 with height minus 16, right wall open', () => {
    const one = createNesGame({ seed: SEED, gameType: { kind: 'qtap', modifier: 17 } });
    const b = one.state().board;
    expect(b[19 * COLS + 8]).not.toBe(0);
    expect(filled(b)).toBe(1);
    for (let row = 0; row < ROWS; row++) expect(b[row * COLS + 9]).toBe(0);

    const full = createNesGame({ seed: SEED, gameType: { kind: 'qtap', modifier: 32 } });
    expect(towerColumn(full.state().board, 8)).toBe(16);
  });

  it('always spawns the longbar and resets the board to just the tower each piece', () => {
    const game = createNesGame({ seed: SEED, gameType: { kind: 'qtap', modifier: 6 } });
    stepUntil(game, (s) => s.sprite !== null, 0, 10);
    expect(game.state().sprite?.piece).toBe('I');
    const towerCells = filled(game.state().board); // 6, the left tower's height
    dropStraightAndSettle(game);
    stepUntil(game, (s) => s.piece !== null, 0, 120);
    expect(game.state().sprite?.piece).toBe('I');
    expect(filled(game.state().board)).toBe(towerCells);
  });
});

describe('tap quantity', () => {
  function openWell(b: Uint8Array, topRow: number): number {
    for (let col = 0; col < COLS; col++) {
      let open = true;
      for (let row = topRow; row < ROWS; row++) if (b[row * COLS + col] !== 0) open = false;
      if (open) return col;
    }
    return -1;
  }

  function tapToColumn(game: NesGame, target: number): void {
    game.advanceFrame(BUTTON.A);
    game.advanceFrame(0);
    for (let g = 0; game.state().piece && g < 120; g++) {
      const col = game.state().piece!.cells[0][1];
      if (col === target) break;
      game.advanceFrame(target < col ? BUTTON.LEFT : BUTTON.RIGHT);
      game.advanceFrame(0);
      game.advanceFrame(0);
    }
  }

  it('fills the bottom `low nibble` rows solid, defaulting to 4 when the nibble is 0', () => {
    // Nibble 0 defaults to 4 filled rows (rows 16 to 19).
    const four = createNesGame({ seed: SEED, gameType: { kind: 'tapqty', modifier: 0 } });
    const bf = four.state().board;
    for (let row = 0; row < 16; row++) {
      for (let col = 0; col < COLS; col++) expect(bf[row * COLS + col]).toBe(0);
    }
    expect(filled(bf)).toBeGreaterThan(0);

    // Nibble 6 fills 6 rows (rows 14 to 19).
    const six = createNesGame({ seed: SEED, gameType: { kind: 'tapqty', modifier: 6 } });
    const b6 = six.state().board;
    for (let row = 0; row < 14; row++) {
      for (let col = 0; col < COLS; col++) expect(b6[row * COLS + col]).toBe(0);
    }
    let row14 = 0;
    for (let col = 0; col < COLS; col++) if (b6[14 * COLS + col] !== 0) row14++;
    expect(row14).toBeGreaterThan(0);
  });

  it('opens exactly one well and flags a distinct next well through the snapshot', () => {
    const s = createNesGame({ seed: SEED, gameType: { kind: 'tapqty', modifier: 4 } }).state();
    const topRow = 16; // 4 fill rows
    const well = openWell(s.board, topRow);
    expect(well).toBeGreaterThanOrEqual(0);
    for (let row = topRow; row < ROWS; row++) expect(s.board[row * COLS + well]).toBe(0);
    // Exactly one column is open across the fill rows.
    let openCols = 0;
    for (let col = 0; col < COLS; col++) {
      let open = true;
      for (let row = topRow; row < ROWS; row++) if (s.board[row * COLS + col] !== 0) open = false;
      if (open) openCols++;
    }
    expect(openCols).toBe(1);
    expect(s.tapQtyNextWell).not.toBeNull();
    expect(s.tapQtyNextWell).not.toBe(well);
    for (let row = topRow; row < ROWS; row++) {
      expect(s.board[row * COLS + s.tapQtyNextWell!]).not.toBe(0);
    }
  });

  it('filling the open well clears the rows and reopens at the flagged next well', () => {
    const game = createNesGame({
      seed: SEED,
      startLevel: 0,
      gameType: { kind: 'tapqty', modifier: 4 },
    });
    const flagged = game.state().tapQtyNextWell;
    const well = openWell(game.state().board, 16);
    tapToColumn(game, well);
    stepUntil(game, (s) => s.lines >= 4, 0, 1600);
    expect(game.state().lines).toBe(4);
    expect(game.state().score).toBe(POINTS_TABLE[4]);
    stepUntil(game, (s) => s.piece !== null, 0, 200);
    expect(openWell(game.state().board, 16)).toBe(flagged);
  });

  it('never levels up: a fill that crosses the transition threshold keeps the start level', () => {
    // The level never goes up in this mode.
    const game = createNesGame({
      seed: SEED,
      startLevel: 0,
      lines: 8,
      gameType: { kind: 'tapqty', modifier: 4 },
    });
    const well = openWell(game.state().board, 16);
    tapToColumn(game, well);
    stepUntil(game, (s) => s.lines >= 12, 0, 1600);
    expect(game.state().lines).toBe(12);
    expect(game.state().level).toBe(0); // a vanilla credit would have stepped to 1 here
    expect(game.state().score).toBe(POINTS_TABLE[4]); // scored at level 0, not a bumped level
  });

  it('the +16 no-burns variant locks the fill without clearing or scoring', () => {
    // Modifier 20 = 16 + 4: four fill rows, no burns.
    const noBurns = createNesGame({
      seed: SEED,
      startLevel: 0,
      gameType: { kind: 'tapqty', modifier: 20 },
    });
    const flagged = noBurns.state().tapQtyNextWell;
    const well = openWell(noBurns.state().board, 16);
    tapToColumn(noBurns, well);
    stepUntil(noBurns, (s) => s.piece === null, 0, 1600);
    run(noBurns, 40);
    expect(noBurns.state().lines).toBe(0); // no burns: the filled rows never clear
    expect(noBurns.state().score).toBe(0); // and never score
    // The well still advances to the flagged one, exactly as the burning variant does.
    stepUntil(noBurns, (s) => s.piece !== null, 0, 200);
    expect(openWell(noBurns.state().board, 16)).toBe(flagged);
  });
});

describe('setups', () => {
  // The eight fixed boards, cell for cell from src/presets/presets.asm, the piece-hash byte and $FF
  // terminator dropped.
  const PRESET_0_Z = [157, 166, 171, 172, 177, 180, 186, 191, 197];
  const PRESET_3_I = [136, 137, 156, 157, 176, 177, 196, 197];

  function filledCells(b: Uint8Array): number[] {
    const out: number[] = [];
    for (let i = 0; i < b.length; i++) if (b[i] !== 0) out.push(i);
    return out;
  }

  function spawnedPieces(preset: GymSetupsPreset, count: number): Piece[] {
    const game = createNesGame({ seed: SEED, gameType: { kind: 'setups', preset } });
    const pieces: Piece[] = [];
    let lastCount = 0;
    for (let i = 0; i < 60000 && pieces.length < count; i++) {
      const s = game.state();
      if (s.spawnCount !== lastCount && s.sprite) {
        pieces.push(s.sprite.piece);
        lastCount = s.spawnCount;
      }
      game.advanceFrame(BUTTON.DOWN);
    }
    return pieces;
  }

  it('loads each preset board cell for cell at game start (preset 0 Z, preset 3 I)', () => {
    const z = createNesGame({ seed: SEED, gameType: { kind: 'setups', preset: 0 } });
    expect(filledCells(z.state().board)).toEqual(PRESET_0_Z);
    const i = createNesGame({ seed: SEED, gameType: { kind: 'setups', preset: 3 } });
    expect(filledCells(i.state().board)).toEqual(PRESET_3_I);
  });

  it('resets the board to just the preset after every piece, so it never tops out', () => {
    const game = createNesGame({ seed: SEED, gameType: { kind: 'setups', preset: 0 } });
    const presetFill = filled(game.state().board); // 9, the Z preset's cells
    // Drop a run of pieces; the board keeps returning to exactly the preset.
    for (let piece = 0; piece < 8; piece++) {
      dropStraightAndSettle(game);
      stepUntil(game, (s) => s.piece !== null, 0, 200);
      expect(filledCells(game.state().board)).toEqual(PRESET_0_Z);
      expect(filled(game.state().board)).toBe(presetFill);
      expect(game.state().gameOver).toBe(false);
    }
  });

  it("filters the piece stream down to the preset's own piece list", () => {
    // Preset 2 is T only; every spawn must be a T.
    expect(spawnedPieces(2, 30).every((p) => p === 'T')).toBe(true);
    // Preset 4 is J and L only; nothing else ever spawns.
    const jl = spawnedPieces(4, 40);
    expect(jl.every((p) => p === 'J' || p === 'L')).toBe(true);
    expect(jl).toContain('J');
    expect(jl).toContain('L');
    // Preset 5 is I, L, J, T; S, O and Z never appear.
    const various = spawnedPieces(5, 60);
    expect(various.every((p) => p === 'I' || p === 'L' || p === 'J' || p === 'T')).toBe(true);
    for (const forbidden of ['S', 'O', 'Z'] as const) expect(various).not.toContain(forbidden);
  });
});

describe('pace', () => {
  it('changes no rule of play: frame for frame identical to a standard game on the same seed', () => {
    const standard = createNesGame({ seed: SEED });
    const pace = createNesGame({ seed: SEED, gameType: { kind: 'pace', modifier: 12 } });
    // A varied but fixed script driven into both at once.
    for (let i = 0; i < 600; i++) {
      const buttons = [0, BUTTON.LEFT, BUTTON.A, BUTTON.DOWN, BUTTON.RIGHT, BUTTON.B][i % 6];
      standard.advanceFrame(buttons);
      pace.advanceFrame(buttons);
      const a = standard.state();
      const b = pace.state();
      expect(b.board).toEqual(a.board);
      expect(b.score).toBe(a.score);
      expect(b.lines).toBe(a.lines);
      expect(b.level).toBe(a.level);
      expect(b.nextPiece).toBe(a.nextPiece);
      expect(b.gameOver).toBe(a.gameOver);
    }
  });

  it('reports score minus the target curve (pace.asm targetTable + interpolation)', () => {
    // Flat base region (lines <= 110): target = base x lines.
    expect(pacePosition(10, 0, 50)).toBe(-3826 * 50);
    // Modifier 15 base is 5640; at 100 lines, score 0.
    expect(pacePosition(15, 0, 100)).toBe(-5640 * 100);
    expect(pacePosition(5, 0, 170)).toBe(-2037 * 170);
    expect(pacePosition(15, 1500060, 230)).toBe(0);
    expect(pacePosition(15, 1600060, 230)).toBe(100000);
    // Past 230 lines the curve has ended, so the readout has no value.
    expect(pacePosition(15, 0, 231)).toBeNull();
  });
});

describe('mode rng', () => {
  it('distinct seeds yield distinct streams, far beyond the old 512-state collapse', () => {
    // The obvious way to do this gave only 512 different games out of 16 million seeds.
    const streams = new Set<string>();
    for (let i = 0; i < 4096; i++) {
      const value = (i * 4099) & 0xffffff;
      const seed = value.toString(16).padStart(6, '0').toUpperCase();
      const rng = createModeRng(parseGymSeed(seed));
      streams.add([rng.nextByte(), rng.nextByte(), rng.nextByte(), rng.nextByte()].join(','));
    }
    expect(streams.size).toBeGreaterThan(4000);
  });
});

describe('replay determinism per game type', () => {
  const cases: Array<{ name: string; gameType: GymGameType }> = [
    { name: 'floor', gameType: { kind: 'floor', height: 4 } },
    { name: 'drought', gameType: { kind: 'drought', modifier: 12 } },
    { name: 'tspins', gameType: { kind: 'tspins' } },
    { name: 'garbage', gameType: { kind: 'garbage', style: 1 } },
    { name: 'transition', gameType: { kind: 'transition', modifier: 5 } },
    { name: 'lowstack', gameType: { kind: 'lowstack', modifier: 9 } },
    { name: 'crunch', gameType: { kind: 'crunch', modifier: 10 } },
    { name: 'btype', gameType: { kind: 'btype', height: 3 } },
    { name: 'qtap', gameType: { kind: 'qtap', modifier: 12 } },
    { name: 'tapqty', gameType: { kind: 'tapqty', modifier: 4 } },
    { name: 'setups', gameType: { kind: 'setups', preset: 5 } },
    { name: 'pace', gameType: { kind: 'pace', modifier: 12 } },
  ];

  for (const { name, gameType } of cases) {
    it(`${name}: replaying a scripted input log reproduces the exact final state`, () => {
      const inputs: number[] = [];
      const game = createNesGame({ seed: SEED, gameType });
      for (let i = 0; i < 400; i++) {
        const buttons = [0, BUTTON.LEFT, BUTTON.A, BUTTON.DOWN, BUTTON.RIGHT, BUTTON.B][i % 6];
        inputs.push(buttons);
        game.advanceFrame(buttons);
        if (game.state().gameOver) break;
      }
      const direct = game.state();
      const replayed = replayNesGame({ seed: SEED, gameType }, inputs.slice(0, direct.frame));
      expect(replayed.board).toEqual(direct.board);
      expect(replayed.score).toBe(direct.score);
      expect(replayed.lines).toBe(direct.lines);
      expect(replayed.level).toBe(direct.level);
      expect(replayed.gameOver).toBe(direct.gameOver);
    });
  }
});
