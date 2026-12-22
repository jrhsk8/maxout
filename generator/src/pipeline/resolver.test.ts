/**
 * Checks the contested-answer resolver: a different-first-move alternative within the eval margin
 * is settled by paired play-forward games, the shape gets its crown flipped, noise and
 * indistinguishable playouts always hold rank-1, and both branches see identical piece sequences.
 */

import { describe, expect, it } from 'vitest';

import {
  applyRestingPlacement,
  boardKey,
  emptyBoard,
  type Grid,
  type Piece,
  type RestingPlacement,
} from '@trainer/core';

import type { MoveQuery } from '../engine/client.js';
import type { ComboContext, ComboEngine, ScoredCombo } from './combo.js';
import { resolveContestedBest } from './resolver.js';

/** A resting placement on the empty-board floor at `col` (rotation 0). */
function floorPlacement(col: number): RestingPlacement {
  return { rotation: 0, col, row: 18 };
}

/** A swept combo whose piece-1 placement and value the test controls. */
function combo(board0: Grid, p1col: number, value: number): ScoredCombo {
  const p1 = floorPlacement(p1col);
  const p2 = floorPlacement(8);
  const board1 = applyRestingPlacement(board0, 'O', p1);
  const board2 = applyRestingPlacement(board1, 'O', p2);
  return { p1, p2, value, board2, boardKey: boardKey(board2) };
}

function withOneClear(before: Grid): Grid {
  const after = structuredClone(before);
  let removed = 0;
  for (let r = 19; r >= 0 && removed < 6; r--) {
    for (let c = 0; c < 10 && removed < 6; c++) {
      if (after[r][c] === 1) {
        after[r][c] = 0;
        removed++;
      }
    }
  }
  return after;
}

const ctx: ComboContext = {
  board: emptyBoard(),
  piece1: 'O',
  piece2: 'O',
  level: 18,
  lines: 0,
};

function scriptedEngine(clearsFor: (startBoard: Grid) => Grid | null): ComboEngine {
  return {
    async getBestMove(query: MoveQuery) {
      const after = clearsFor(query.board);
      if (!after) return null;
      return { rotation: 0, x: 0, y: 0, board: after, totalValue: 0 };
    },
    async rateMove() {
      throw new Error('resolver playouts never rate moves');
    },
  };
}

const inertEngine = scriptedEngine(() => null);

const sameBoard = (a: Grid, b: Grid) => JSON.stringify(a) === JSON.stringify(b);

describe('resolveContestedBest', () => {
  it('is uncontested when every close combo shares the first move', async () => {
    const ranked = [combo(ctx.board, 0, 100), combo(ctx.board, 0, 99), combo(ctx.board, 0, 95)];
    const decision = await resolveContestedBest(inertEngine, ctx, ranked, 'X.....');
    expect(decision.kind).toBe('uncontested');
  });

  it('is uncontested when the different first move sits beyond the margin', async () => {
    const ranked = [combo(ctx.board, 0, 100), combo(ctx.board, 4, 40)];
    const decision = await resolveContestedBest(inertEngine, ctx, ranked, 'X.....');
    expect(decision.kind).toBe('uncontested');
  });

  it('holds rank-1 when the playouts cannot tell the branches apart', async () => {
    // They tie, so the answer can't change.
    const ranked = [combo(ctx.board, 0, 100), combo(ctx.board, 4, 100)];
    const decision = await resolveContestedBest(inertEngine, ctx, ranked, 'X.....', {
      margin: 30,
      seeds: 4,
      pieces: 5,
    });
    expect(decision.kind).toBe('held');
  });

  it('crowns the alternative in the0 shape: eval tie, realized score disagrees', async () => {
    const rank1 = combo(ctx.board, 0, 100);
    const alt = combo(ctx.board, 4, 100);
    const engine = scriptedEngine((start) =>
      sameBoard(start, alt.board2) ? withOneClear(start) : null,
    );
    const decision = await resolveContestedBest(engine, ctx, [rank1, alt], 'X.....', {
      margin: 30,
      seeds: 4,
      pieces: 3,
    });
    expect(decision.kind).toBe('crowned');
    if (decision.kind === 'crowned') {
      expect(decision.best).toBe(alt);
      expect(decision.altWins).toBe(4);
      expect(decision.meanDiff).toBe(760); // one single at level 18: 40 x 19
    }
  });

  it('holds rank-1 when the playouts favor it', async () => {
    const rank1 = combo(ctx.board, 0, 100);
    const alt = combo(ctx.board, 4, 95);
    // Only the RANK-1 branch banks a clear: the alt must be held.
    const engine = scriptedEngine((start) =>
      sameBoard(start, rank1.board2) ? withOneClear(start) : null,
    );
    const decision = await resolveContestedBest(engine, ctx, [rank1, alt], 'X.....', {
      margin: 30,
      seeds: 4,
      pieces: 3,
    });
    expect(decision.kind).toBe('held');
  });

  it('feeds both branches identical piece sequences per seed', async () => {
    const rank1 = combo(ctx.board, 0, 100);
    const alt = combo(ctx.board, 4, 100);
    const seen = new Map<string, Piece[]>();
    const engine: ComboEngine = {
      async getBestMove(query: MoveQuery) {
        const key = JSON.stringify(query.board);
        const list = seen.get(key) ?? [];
        list.push(query.currentPiece);
        seen.set(key, list);
        return null;
      },
      async rateMove() {
        throw new Error('never');
      },
    };
    await resolveContestedBest(engine, ctx, [rank1, alt], 'X.....', {
      margin: 30,
      seeds: 3,
      pieces: 2,
    });
    const a = seen.get(JSON.stringify(rank1.board2));
    const b = seen.get(JSON.stringify(alt.board2));
    expect(a).toBeDefined();
    expect(a).toEqual(b);
  });
});
