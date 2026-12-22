/**
 * Checks the frame-accurate NES engine port against documented and console-verified console
 * behavior.
 */

import { describe, expect, it } from 'vitest';

import { createNesGame, replayNesGame } from './frame-engine.js';
import { gymPieceSequence } from './gym-rng.js';
import { BUTTON } from './nes-tables.js';
import { ALL_BUT_COL0, boardRows, dasLeftAndDrop, run } from './test-support.js';

// CAFE01's verified sequence starts I, S, L, J, Z, ...
const SEED = 'CAFE01';

describe('game-start gravity grace', () => {
  it('the first piece does not fall for 96 frames, then falls at level-18 speed', () => {
    const game = createNesGame({ seed: SEED });
    run(game, 96);
    expect(game.state().piece?.y).toBe(0);
    run(game, 1);
    expect(game.state().piece?.y).toBe(1);
    run(game, 3); // one row per 3 frames at level 18
    expect(game.state().piece?.y).toBe(2);
  });

  it('pressing down cancels the grace immediately', () => {
    const game = createNesGame({ seed: SEED });
    run(game, 5, BUTTON.DOWN);
    expect(game.state().piece!.y).toBeGreaterThan(0);
  });

  it('level 19 falls one row per 2 frames', () => {
    const game = createNesGame({ seed: SEED, startLevel: 19 });
    run(game, 97);
    const y0 = game.state().piece!.y;
    run(game, 4);
    expect(game.state().piece!.y).toBe(y0 + 2);
  });

  it('level 9 falls one row per 6 frames (half the speed of 18)', () => {
    const game = createNesGame({ seed: SEED, startLevel: 9 });
    run(game, 97);
    const y0 = game.state().piece!.y;
    run(game, 12);
    expect(game.state().piece!.y).toBe(y0 + 2);
  });
});

describe('DAS (16-frame delay, then every 6)', () => {
  it('shifts on press, again 16 frames later, then every 6', () => {
    const game = createNesGame({ seed: SEED });
    game.advanceFrame(BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(6);
    run(game, 15, BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(6);
    run(game, 1, BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(7);
    run(game, 5, BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(7);
    run(game, 1, BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(8);
  });

  it('holding down blocks lateral movement', () => {
    const game = createNesGame({ seed: SEED });
    run(game, 3, BUTTON.RIGHT | BUTTON.DOWN);
    expect(game.state().piece!.x).toBe(5);
  });

  it('a wall-charged DAS shifts the next piece on its first control frame', () => {
    const game = createNesGame({ seed: SEED });
    run(game, 40, BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(2); // I horizontal: leftmost x is 2
    while (game.state().spawnCount === 1 && !game.state().gameOver) {
      game.advanceFrame(BUTTON.LEFT | BUTTON.DOWN);
    }
    // Piece 2 has spawned (still held left, never newly pressed).
    const spawnX = game.state().piece?.x ?? 5;
    game.advanceFrame(BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(spawnX - 1);
  });
});

// The game looks at Down first, so holding it stops the DAS charge from changing.
describe('down as a DAS clutch', () => {
  function charged(startLevel: number) {
    const game = createNesGame({ seed: SEED, startLevel });
    run(game, 60, BUTTON.RIGHT);
    return game;
  }

  it('re-pressing the other direction spends the bank and recharges from scratch', () => {
    const game = charged(18);
    const x0 = game.state().piece!.x;
    game.advanceFrame(BUTTON.LEFT); // fresh press: one shift, counter to 0
    expect(game.state().piece!.x).toBe(x0 - 1);
    run(game, 15, BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(x0 - 1);
    run(game, 1, BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(x0 - 2); // 16 frames for the second shift
  });

  it('swapping direction under a held down keeps the bank', () => {
    const game = charged(18);
    const x0 = game.state().piece!.x;
    run(game, 4, BUTTON.DOWN | BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(x0);
    run(game, 1, BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(x0 - 1);
    run(game, 5, BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(x0 - 1);
    run(game, 1, BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(x0 - 2); // 6 frames, not 16
  });

  it('costs no fall speed, because a direction cancels the soft drop', () => {
    const plain = createNesGame({ seed: SEED, startLevel: 29 });
    run(plain, 100); // past the 96-frame start grace, which down ends on its own
    const y0 = plain.state().piece!.y;
    run(plain, 5);
    const clutch = createNesGame({ seed: SEED, startLevel: 29 });
    run(clutch, 100);
    run(clutch, 5, BUTTON.DOWN | BUTTON.LEFT);
    expect(clutch.state().piece!.y).toBe(plain.state().piece!.y);
    expect(plain.state().piece!.y).toBe(y0 + 5);
  });

  it('suppresses the stale shift a held direction fires at spawn', () => {
    const xAtSecondSpawn = (buttons: number): number => {
      const game = createNesGame({ seed: SEED, startLevel: 18 });
      while (game.state().spawnCount === 1 && !game.state().gameOver) {
        game.advanceFrame(buttons);
      }
      game.advanceFrame(buttons);
      return game.state().piece!.x;
    };
    expect(xAtSecondSpawn(BUTTON.LEFT)).toBe(4); // banked charge fires at once
    expect(xAtSecondSpawn(BUTTON.DOWN | BUTTON.LEFT)).toBe(5);
  });
});

describe('rotation (no wall kicks)', () => {
  it('A rotates; a blocked rotation is a no-op', () => {
    const game = createNesGame({ seed: SEED });
    game.advanceFrame(BUTTON.A);
    expect(game.state().piece!.orientationId).toBe(0x11);
    // DAS to the left wall: vertical I sits at x=0.
    run(game, 60, BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(0);
    // Rotating back to horizontal needs cells at x-2, off the wall, so it is blocked.
    game.advanceFrame(BUTTON.A);
    expect(game.state().piece!.orientationId).toBe(0x11);
  });
});

describe('soft drop', () => {
  it('drops one row per 2 frames while held', () => {
    const game = createNesGame({ seed: SEED });
    game.advanceFrame(BUTTON.DOWN);
    const y0 = game.state().piece!.y;
    run(game, 8, BUTTON.DOWN);
    expect(game.state().piece!.y).toBe(y0 + 4);
  });

  it('scores pushdown points on lock (rows held - 1)', () => {
    const game = createNesGame({ seed: SEED });
    while (game.state().spawnCount === 1 && !game.state().gameOver) {
      game.advanceFrame(BUTTON.DOWN);
    }
    expect(game.state().score).toBeGreaterThan(0);
    expect(game.state().score).toBeLessThan(25);
  });

  it('pins the exact pushdown score (the notorious BCD routine, port-pinned)', () => {
    // These numbers come from the real game. Don't work them out again by hand.
    const pin = (startLevel: number): number => {
      const game = createNesGame({ seed: SEED, startLevel });
      while (game.state().spawnCount === 1 && !game.state().gameOver) {
        game.advanceFrame(BUTTON.DOWN);
      }
      return game.state().score;
    };
    expect([pin(18), pin(0)]).toEqual([13, 13]);
  });
});

describe('spawn lag (ARE)', () => {
  function measureAre(stackRows: number[]): number {
    const game = createNesGame({
      seed: SEED,
      board: stackRows.length ? boardRows(stackRows, ALL_BUT_COL0) : undefined,
    });
    // Lock the first piece by soft-dropping in place (cols 3-6, no clears).
    while (game.state().piece !== null) game.advanceFrame(BUTTON.DOWN);
    let lag = 0;
    while (game.state().piece === null && !game.state().gameOver) {
      game.advanceFrame(0);
      lag++;
    }
    return lag;
  }

  it('matches console exactly: 10 at the floor, +2 per 4 rows of lock height, max 18', () => {
    expect(measureAre([])).toBe(10);
    const stack = (h: number) => Array.from({ length: h }, (_, i) => 19 - i);
    expect(measureAre(stack(4))).toBe(12);
    expect(measureAre(stack(8))).toBe(14);
    expect(measureAre(stack(12))).toBe(16);
    expect(measureAre(stack(16))).toBe(18);
  });
});

describe('line clears and scoring', () => {
  it('a vertical I in the well clears a tetris: 1200 x (level+1), lines 4', () => {
    const game = createNesGame({
      seed: SEED,
      board: boardRows([16, 17, 18, 19], ALL_BUT_COL0),
    });
    dasLeftAndDrop(game, true);
    expect(game.state().gameOver).toBe(false);
    let waited = 0;
    while (game.state().piece === null && waited++ < 60) game.advanceFrame(0);
    const state = game.state();
    expect(state.lines).toBe(4);
    expect(state.level).toBe(18);
    expect(state.score).toBeGreaterThanOrEqual(1200 * 19);
    expect(state.score).toBeLessThan(1200 * 19 + 30); // + pushdown only
    expect(Array.from(state.board).every((cell) => cell === 0)).toBe(true);
  });

  it('a single line clear scores 40 x (level+1)', () => {
    const game = createNesGame({
      seed: SEED,
      board: boardRows([19], ALL_BUT_COL0),
    });
    dasLeftAndDrop(game, true);
    let waited = 0;
    while (game.state().piece === null && waited++ < 60) game.advanceFrame(0);
    const state = game.state();
    expect(state.lines).toBe(1);
    expect(state.score).toBeGreaterThanOrEqual(40 * 19);
    // The vertical I's other three cells survive above the cleared row.
    expect(state.board[19 * 10]).not.toBe(0);
  });

  it('the clear dissolve delays the next spawn beyond a no-clear lock', () => {
    const clearGame = createNesGame({
      seed: SEED,
      board: boardRows([19], ALL_BUT_COL0),
    });
    dasLeftAndDrop(clearGame, true);
    let clearLag = 0;
    while (clearGame.state().piece === null && clearLag < 99) {
      clearGame.advanceFrame(0);
      clearLag++;
    }
    const plainGame = createNesGame({ seed: SEED });
    dasLeftAndDrop(plainGame, true);
    let plainLag = 0;
    while (plainGame.state().piece === null && plainLag < 99) {
      plainGame.advanceFrame(0);
      plainLag++;
    }
    expect(plainLag).toBe(10);
    expect(clearLag).toBe(28); // + the ~18-frame dissolve, exactly as console
  });

  it('reaching 130 lines from an 18 start transitions to level 19, paying new-level points', () => {
    const game = createNesGame({
      seed: SEED,
      lines: 128,
      board: boardRows([18, 19], ALL_BUT_COL0),
    });
    dasLeftAndDrop(game, true); // vertical I clears rows 18+19
    run(game, 60);
    const state = game.state();
    expect(state.lines).toBe(130);
    expect(state.level).toBe(19);
    expect(state.score).toBeGreaterThanOrEqual(100 * 20);
  });
});

describe('display layer (what the screen shows)', () => {
  function watchClear(rows: number[]) {
    const game = createNesGame({ seed: SEED, board: boardRows(rows, ALL_BUT_COL0) });
    dasLeftAndDrop(game, true); // vertical I in col 0 clears `rows`
    let flashes = 0;
    let sawCenterOutPartial = false;
    let frames = 0;
    while (game.state().piece === null && frames++ < 99) {
      game.advanceFrame(0);
      const s = game.state();
      if (s.tetrisFlash) flashes++;
      // On screen the middle of the row is gone and the ends are still there.
      const row = rows[rows.length - 1] * 10;
      if (s.displayBoard[row + 4] === 0 && s.displayBoard[row + 9] !== 0) {
        sawCenterOutPartial = true;
      }
    }
    return { game, flashes, sawCenterOutPartial };
  }

  it('a tetris dissolves center-out and flashes the background white', () => {
    const { game, flashes, sawCenterOutPartial } = watchClear([16, 17, 18, 19]);
    expect(sawCenterOutPartial).toBe(true);
    expect(flashes).toBeGreaterThanOrEqual(4);
    const s = game.state();
    expect(Array.from(s.displayBoard)).toEqual(Array.from(s.board));
  });

  it('a single clear dissolves the same way but never flashes', () => {
    const { flashes, sawCenterOutPartial } = watchClear([19]);
    expect(sawCenterOutPartial).toBe(true);
    expect(flashes).toBe(0);
  });
});

describe('top out', () => {
  it('a spawn overlapping the stack ends the game', () => {
    const game = createNesGame({
      seed: SEED,
      board: boardRows(
        Array.from({ length: 20 }, (_, r) => r),
        [4, 5, 6],
      ),
    });
    run(game, 10, BUTTON.DOWN);
    expect(game.state().gameOver).toBe(true);
    expect(game.state().endReason).toBe('topout');
  });

  it('level 39+ doubles gravity (super killscreen) but the game continues', () => {
    const game = createNesGame({ seed: SEED, startLevel: 39 });
    game.advanceFrame(BUTTON.DOWN);
    const y0 = game.state().piece!.y;
    run(game, 3);
    // Two rows per frame: double the level-29+ one-per-frame speed.
    expect(game.state().piece!.y).toBe(y0 + 6);
    expect(game.state().gameOver).toBe(false);
  });

  it('level 39+ with DOWN held routes the forced drops through the hold-down path too', () => {
    // The killscreen's two forced dropTetrimino calls do not just run gravity twice.
    const game = createNesGame({ seed: SEED, startLevel: 39 });
    game.advanceFrame(BUTTON.DOWN);
    const y0 = game.state().piece!.y;
    run(game, 6, BUTTON.DOWN);
    expect(game.state().piece!.y).toBe(y0 + 15);
    while (game.state().spawnCount === 1 && !game.state().gameOver) {
      game.advanceFrame(BUTTON.DOWN);
    }
    expect(game.state().score).toBe(10);
    expect(game.state().gameOver).toBe(false);
  });

  it('a match cap at 49 ends the game as capped; solo (no cap) plays on', () => {
    const reach49 = (capLevel?: number) => {
      const game = createNesGame({
        seed: SEED,
        startLevel: 48,
        lines: 309,
        capLevel,
        board: boardRows([19], ALL_BUT_COL0),
      });
      dasLeftAndDrop(game, true); // vertical I clears row 19 -> 310 -> level 49
      run(game, 30);
      return game.state();
    };
    const capped = reach49(49);
    expect(capped.level).toBe(49);
    expect(capped.gameOver).toBe(true);
    expect(capped.endReason).toBe('capped');
    const solo = reach49(undefined);
    expect(solo.level).toBe(49);
    expect(solo.gameOver).toBe(false);
  });

  it('an unattended game eventually tops out', () => {
    const game = createNesGame({ seed: SEED });
    run(game, 60 * 120);
    expect(game.state().gameOver).toBe(true);
  });
});

describe('piece sequence and determinism', () => {
  it('spawns follow the seeded Gym sequence', () => {
    const game = createNesGame({ seed: SEED });
    const seen: string[] = [game.state().piece!.piece];
    let lastSpawn = 1;
    while (!game.state().gameOver && seen.length < 8) {
      game.advanceFrame(BUTTON.DOWN);
      const s = game.state();
      if (s.spawnCount > lastSpawn && s.piece) {
        lastSpawn = s.spawnCount;
        seen.push(s.piece.piece);
      }
    }
    expect(seen.join('')).toBe(gymPieceSequence(SEED, seen.length).join(''));
  });

  it('replaying an input log reproduces the exact same game', () => {
    const inputs = new Uint8Array(1200);
    for (let i = 0; i < inputs.length; i++) {
      const phase = (i * 7919) % 97;
      inputs[i] =
        (phase < 20 ? BUTTON.LEFT : phase < 40 ? BUTTON.RIGHT : 0) |
        (phase % 13 === 0 ? BUTTON.A : 0) |
        (phase > 80 ? BUTTON.DOWN : 0);
    }
    const a = replayNesGame({ seed: SEED }, inputs);
    const b = replayNesGame({ seed: SEED }, inputs);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.frame).toBe(inputs.length);
  });
});

describe('snapshot exposes the DAS counter and play state for bots', () => {
  it('counts a held direction up to full charge and shows the two-frame spawn phase', () => {
    const game = createNesGame({ seed: 'F8E311', startLevel: 18 });
    // Hold left: the first frame is a fresh press (counter 0), then it climbs.
    game.advanceFrame(BUTTON.LEFT);
    expect(game.state().dasCounter).toBe(0);
    for (let i = 0; i < 5; i++) game.advanceFrame(BUTTON.LEFT);
    expect(game.state().dasCounter).toBe(5);
    expect(game.state().playState).toBe(1);

    let guard = 0;
    while (game.state().playState === 1 && guard++ < 2000) game.advanceFrame(BUTTON.DOWN);
    const phases: number[] = [];
    while (game.state().playState !== 1 && guard++ < 4000) {
      phases.push(game.state().playState);
      game.advanceFrame(0);
    }
    expect(phases.filter((p) => p === 8)).toHaveLength(2);
  });
});
