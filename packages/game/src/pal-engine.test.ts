/** NTSC defaults are asserted untouched alongside each swap. */

import { describe, expect, it } from 'vitest';

import { createNesGame, replayNesGame } from './frame-engine.js';
import { BUTTON, FRAMES_PER_DROP_PAL, framesPerDrop } from './nes-tables.js';
import { run } from './test-support.js';

// The same console-verified seed the NTSC engine tests drive (first piece: I).
const SEED = 'CAFE01';

describe('the PAL gravity table', () => {
  it('matches the PAL ROM bytes and floors at 1 from level 19', () => {
    // $24,$20,$1D,$19,$16,$12,$0F,$0B,$07,$05 then 4,4,4,3,3,3,2,2,2 and 1s.
    expect(FRAMES_PER_DROP_PAL.slice(0, 10)).toEqual([36, 32, 29, 25, 22, 18, 15, 11, 7, 5]);
    expect(framesPerDrop(18, 'pal')).toBe(2);
    expect(framesPerDrop(19, 'pal')).toBe(1);
    expect(framesPerDrop(29, 'pal')).toBe(1);
    expect(framesPerDrop(50, 'pal')).toBe(1);
    expect(framesPerDrop(18)).toBe(3);
    expect(framesPerDrop(19)).toBe(2);
  });
});

describe('PAL game-start gravity grace ($B4 = -76)', () => {
  it('the first piece does not fall for 76 frames, then falls at level-18 speed', () => {
    const game = createNesGame({ seed: SEED, region: 'pal' });
    run(game, 76);
    expect(game.state().piece?.y).toBe(0);
    run(game, 1);
    expect(game.state().piece?.y).toBe(1);
    run(game, 2); // one row per 2 frames at PAL level 18
    expect(game.state().piece?.y).toBe(2);
  });

  it('pressing down cancels the grace immediately, same as NTSC', () => {
    const game = createNesGame({ seed: SEED, region: 'pal' });
    run(game, 5, BUTTON.DOWN);
    expect(game.state().piece!.y).toBeGreaterThan(0);
  });

  it('a PAL level 19 start falls one row per frame from the first post-grace frame', () => {
    const game = createNesGame({ seed: SEED, region: 'pal', startLevel: 19 });
    run(game, 77);
    const y0 = game.state().piece!.y;
    run(game, 3);
    expect(game.state().piece!.y).toBe(y0 + 3);
  });
});

describe('PAL DAS (12-frame charge, then every 4)', () => {
  it('shifts on press, again 12 frames later, then every 4', () => {
    const game = createNesGame({ seed: SEED, region: 'pal' });
    game.advanceFrame(BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(6);
    run(game, 11, BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(6);
    run(game, 1, BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(7);
    run(game, 3, BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(7);
    run(game, 1, BUTTON.RIGHT);
    expect(game.state().piece!.x).toBe(8);
  });

  it('a wall charge is 12, so a charged next piece shifts on its first control frame', () => {
    const game = createNesGame({ seed: SEED, region: 'pal' });
    run(game, 40, BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(2); // I horizontal: leftmost x is 2
    while (game.state().spawnCount === 1 && !game.state().gameOver) {
      game.advanceFrame(BUTTON.LEFT | BUTTON.DOWN);
    }
    const spawnX = game.state().piece?.x ?? 5;
    game.advanceFrame(BUTTON.LEFT);
    expect(game.state().piece!.x).toBe(spawnX - 1);
  });
});

describe('no super killscreen on PAL (owner ruling 2026-07-22)', () => {
  it('level 39 PAL falls one row per frame; level 39 NTSC falls two', () => {
    const pal = createNesGame({ seed: SEED, region: 'pal', startLevel: 39 });
    run(pal, 77);
    const py0 = pal.state().piece!.y;
    run(pal, 2);
    expect(pal.state().piece!.y).toBe(py0 + 2); // 1 row per frame, no doubling

    const ntsc = createNesGame({ seed: SEED, startLevel: 39 });
    run(ntsc, 97);
    const ny0 = ntsc.state().piece!.y;
    run(ntsc, 2);
    expect(ntsc.state().piece!.y).toBe(ny0 + 4); // SKS: 2 rows per frame
  });
});

describe('shared-code behavior is untouched by the region swap', () => {
  it('a PAL game and an NTSC game on the same seed draw the same piece sequence', () => {
    const pal = createNesGame({ seed: SEED, region: 'pal' });
    const ntsc = createNesGame({ seed: SEED });
    const palPieces: string[] = [pal.state().piece!.piece];
    const ntscPieces: string[] = [ntsc.state().piece!.piece];
    while (palPieces.length < 8 && !pal.state().gameOver) {
      const before = pal.state().spawnCount;
      pal.advanceFrame(BUTTON.DOWN);
      if (pal.state().spawnCount > before) palPieces.push(pal.state().piece!.piece);
    }
    while (ntscPieces.length < 8 && !ntsc.state().gameOver) {
      const before = ntsc.state().spawnCount;
      ntsc.advanceFrame(BUTTON.DOWN);
      if (ntsc.state().spawnCount > before) ntscPieces.push(ntsc.state().piece!.piece);
    }
    expect(palPieces).toEqual(ntscPieces);
  });

  it('a PAL single still pays 40 times level plus one', () => {
    // Level 0 with a near-full bottom row: soft-drop the I in flat to clear it.
    const board = new Uint8Array(200);
    for (const col of [0, 1, 2, 3, 4, 5]) board[19 * 10 + col] = 1;
    const game = createNesGame({ seed: SEED, region: 'pal', startLevel: 0, board });
    run(game, 30, BUTTON.RIGHT); // wall-charge right: I flat covers cols 6-9
    while (game.state().piece !== null && !game.state().gameOver) {
      game.advanceFrame(BUTTON.DOWN | BUTTON.RIGHT);
    }
    run(game, 40);
    expect(game.state().lines).toBe(1);
    expect(game.state().score).toBeGreaterThanOrEqual(40); // 40 x (0+1) plus pushdown
  });

  it('a PAL replay reproduces exactly', () => {
    const inputs: number[] = [];
    const game = createNesGame({ seed: SEED, region: 'pal' });
    for (let i = 0; i < 900; i++) {
      const buttons = i % 3 === 0 ? BUTTON.DOWN : i % 7 === 0 ? BUTTON.LEFT : 0;
      inputs.push(buttons);
      game.advanceFrame(buttons);
    }
    const live = game.state();
    const replayed = replayNesGame({ seed: SEED, region: 'pal' }, inputs);
    expect(replayed.board).toEqual(live.board);
    expect(replayed.score).toBe(live.score);
    expect(replayed.lines).toBe(live.lines);
    expect(replayed.spawnCount).toBe(live.spawnCount);
    expect(replayed.frame).toBe(live.frame);
  });
});
