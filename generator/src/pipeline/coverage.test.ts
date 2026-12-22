/** It enters the table with an ANCHORED value. */

import { describe, expect, it } from 'vitest';

import {
  applyRestingPlacement,
  boardKey,
  boardMetrics,
  emptyBoard,
  type Grid,
} from '@trainer/core';

import type { MoveQuery } from '../engine/client.js';
import {
  type ComboContext,
  type ComboEngine,
  CORRECT_GAP_MARGIN,
  DAS_SPEED_TIMELINE,
  sweepCombos,
} from './combo.js';

function fakeEngine(refuse: (after: Grid) => boolean): ComboEngine {
  return {
    async getBestMove() {
      throw new Error('sweep never asks for best moves');
    },
    async rateMove(_query: MoveQuery, after: Grid) {
      if (refuse(after)) throw new Error('player move not found');
      const m = boardMetrics(after);
      return { playerValue: 1000 - 10 * m.maxHeight - 50 * m.holes, bestValue: 1000 };
    },
  };
}

const refuseKeys = (keys: Set<string>) => (after: Grid) => keys.has(boardKey(after));

const ctx: ComboContext = {
  board: emptyBoard(),
  piece1: 'O',
  piece2: 'O',
  level: 18,
  lines: 0,
};

function outcomeKey(col1: number, col2: number): string {
  const p1 = { rotation: 0, col: col1, row: 18 };
  const board1 = applyRestingPlacement(ctx.board, 'O', p1);
  // Resting row of the second O: stacked when the columns collide, floor else.
  const row2 = col2 === col1 ? 16 : 18;
  const board2 = applyRestingPlacement(board1, 'O', { rotation: 0, col: col2, row: row2 });
  return boardKey(board2);
}

describe('rank coverage', () => {
  it('anchors a refused outcome at its equally-clean rated sibling, below rank-1', async () => {
    // Refuse the O-stack at column 0; the identical-shape stack at column 2 stays rated.
    const refusedKey = outcomeKey(0, 0);
    const siblingKey = outcomeKey(2, 2);
    const swept = await sweepCombos(
      fakeEngine(refuseKeys(new Set([refusedKey]))),
      ctx,
      DAS_SPEED_TIMELINE,
    );

    const refused = swept.find((c) => c.boardKey === refusedKey);
    const sibling = swept.find((c) => c.boardKey === siblingKey);
    expect(refused).toBeDefined();
    expect(sibling).toBeDefined();
    expect(refused!.value).toBe(sibling!.value);
    expect(refused!.value).toBeLessThan(swept[0].value);
  });

  it('drops a refused outcome a full grading margin below the floor when nothing rated is as dirty', async () => {
    // The ones it refuses are all messier than the ones it rated, so they can't pass.
    const tall = (after: Grid) => boardMetrics(after).maxHeight > 2;
    const swept = await sweepCombos(fakeEngine(tall), ctx, DAS_SPEED_TIMELINE);

    const rated = swept.filter((c) => boardMetrics(c.board2).maxHeight <= 2);
    const anchored = swept.filter((c) => boardMetrics(c.board2).maxHeight > 2);
    expect(rated.length).toBeGreaterThan(0);
    expect(anchored.length).toBeGreaterThan(0);
    const floor = Math.min(...rated.map((c) => c.value)) - CORRECT_GAP_MARGIN;
    for (const c of anchored) expect(c.value).toBe(floor);
  });

  it('covers the whole enumeration: refused outcomes appear exactly once each', async () => {
    const refusedKey = outcomeKey(4, 4);
    const swept = await sweepCombos(
      fakeEngine(refuseKeys(new Set([refusedKey]))),
      ctx,
      DAS_SPEED_TIMELINE,
    );
    expect(swept.filter((c) => c.boardKey === refusedKey)).toHaveLength(1);
  });
});
