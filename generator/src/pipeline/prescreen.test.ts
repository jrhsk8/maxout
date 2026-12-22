/** Checks the maneuver pre-screen's skip/keep rule. */

import { describe, expect, it } from 'vitest';

import { emptyBoard, type Grid } from '@trainer/core';

import type { EngineMove, MoveQuery } from '../engine/client.js';
import { maneuverWorthSweeping, PRESCREEN_MARGIN } from './prescreen.js';

function oracle(value: (q: MoveQuery) => number | null) {
  return {
    async getBestMove(q: MoveQuery): Promise<EngineMove | null> {
      const v = value(q);
      if (v === null) return null;
      return { rotation: 0, x: 0, y: 0, board: q.board as Grid, totalValue: v };
    },
  };
}

const board = emptyBoard();
const tuck = { rotation: 1, row: 16, col: 4 };

describe('maneuverWorthSweeping (the cheap pre-screen)', () => {
  it('skips when the conventional line clearly beats the maneuver line', async () => {
    // Conventional worth 100; maneuver follow-up worth 100 - margin - 1.
    const engine = oracle((q) => (q.nextPiece === null ? 100 - PRESCREEN_MARGIN - 1 : 100));
    expect(await maneuverWorthSweeping(engine, board, 'I', 'O', tuck, 'X.....')).toBe(false);
  });

  it('keeps a maneuver within the margin (borderline pays for the real sweep)', async () => {
    const engine = oracle((q) => (q.nextPiece === null ? 100 - PRESCREEN_MARGIN : 100));
    expect(await maneuverWorthSweeping(engine, board, 'I', 'O', tuck, 'X.....')).toBe(true);
  });

  it('keeps a maneuver that outright wins', async () => {
    const engine = oracle((q) => (q.nextPiece === null ? 150 : 100));
    expect(await maneuverWorthSweeping(engine, board, 'I', 'O', tuck, 'X.....')).toBe(true);
  });

  it('skips when the maneuver leaves piece 2 no legal follow-up', async () => {
    const engine = oracle((q) => (q.nextPiece === null ? null : 100));
    expect(await maneuverWorthSweeping(engine, board, 'I', 'O', tuck, 'X.....')).toBe(false);
  });

  it('fails open when the conventional line has no move at all', async () => {
    const engine = oracle((q) => (q.nextPiece === null ? 10 : null));
    expect(await maneuverWorthSweeping(engine, board, 'I', 'O', tuck, 'X.....')).toBe(true);
  });
});
