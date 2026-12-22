/**
 * Checks placement extraction: a stored log slices into per-piece positions whose boards chain
 * correctly and whose count matches the game's spawns.
 */

import { describe, expect, it } from 'vitest';

import { createNesGame } from '@trainer/game';

import { extractPlacements } from './extract.js';

/** Plays a gravity-only game to completion, returning its log and finals. */
function gravityGame(seed: string, startLevel: number) {
  const game = createNesGame({ seed, startLevel });
  const inputs: number[] = [];
  while (!game.state().gameOver && inputs.length < 200_000) {
    game.advanceFrame(0);
    inputs.push(0);
  }
  return { inputs, final: game.state() };
}

describe('extractPlacements', () => {
  it('slices a finished game into chained per-piece positions', () => {
    const { inputs, final } = gravityGame('CAFE01', 18);
    const placements = extractPlacements({ seed: 'CAFE01', startLevel: 18 }, inputs);

    expect(placements.length).toBe(final.spawnCount);
    expect(placements[0].boardBefore.every((c) => c === 0)).toBe(true);
    expect(placements[0].index).toBe(1);

    for (let i = 1; i < placements.length; i++) {
      expect(placements[i].boardBefore).toEqual(placements[i - 1].boardAfter);
      expect(placements[i].score).toBe(placements[i - 1].scoreAfter);
      expect(placements[i].frame).toBeGreaterThan(placements[i - 1].frame);
    }

    // The last piece's after-state is the end-of-game board.
    expect(placements[placements.length - 1].scoreAfter).toBe(final.score);
  });

  it('is deterministic: the same log extracts identically twice', () => {
    const { inputs } = gravityGame('BADA55', 15);
    const a = extractPlacements({ seed: 'BADA55', startLevel: 15 }, inputs);
    const b = extractPlacements({ seed: 'BADA55', startLevel: 15 }, inputs);
    expect(a).toEqual(b);
  });
});
