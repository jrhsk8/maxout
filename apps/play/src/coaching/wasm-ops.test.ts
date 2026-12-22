/** Checks createWasmCoachOps against a stub AnalysisEngine. */

import { describe, expect, it, vi } from 'vitest';

import { emptyBoard, encodeBoard, type Grid } from '@trainer/core';

import type { AnalysisEngine } from '../analysis/index.js';
import type { CoachQuery } from './index.js';
import { createWasmCoachOps } from './wasm-ops.js';

function boardWithCell(row: number, col: number): Grid {
  const g = emptyBoard();
  g[row][col] = 1;
  return g;
}

const RESULT_BOARD = boardWithCell(19, 0);
const RESULT_ENCODED = encodeBoard(RESULT_BOARD);

function stubQuery(): CoachQuery {
  return { board: emptyBoard(), piece: 'O', nextPiece: 'T', level: 18, lines: 0, timeline: 'X...' };
}

describe('createWasmCoachOps.bestBoard', () => {
  it('decodes the resulting board into a Grid', async () => {
    const bestMove = vi.fn().mockReturnValue({ resultingBoard: RESULT_ENCODED });
    const engine: AnalysisEngine = { bestMove, rateMove: vi.fn(), topMoves: vi.fn() };
    const ops = createWasmCoachOps(engine);
    const board = await ops.bestBoard(stubQuery());
    expect(board).toEqual(RESULT_BOARD);
  });

  it('returns null when the engine has no legal move', async () => {
    const bestMove = vi.fn().mockReturnValue({ resultingBoard: null });
    const engine: AnalysisEngine = { bestMove, rateMove: vi.fn(), topMoves: vi.fn() };
    const ops = createWasmCoachOps(engine);
    expect(await ops.bestBoard(stubQuery())).toBeNull();
  });

  it('memoizes: the same query only calls the engine once', async () => {
    const bestMove = vi.fn().mockReturnValue({ resultingBoard: RESULT_ENCODED });
    const engine: AnalysisEngine = { bestMove, rateMove: vi.fn(), topMoves: vi.fn() };
    const ops = createWasmCoachOps(engine);
    await ops.bestBoard(stubQuery());
    await ops.bestBoard(stubQuery());
    expect(bestMove).toHaveBeenCalledTimes(1);
  });
});

describe('createWasmCoachOps.rateMove', () => {
  it('returns the engine ratings', async () => {
    const rateMove = vi.fn().mockReturnValue({ playerValue: 10, bestValue: 25 });
    const engine: AnalysisEngine = {
      bestMove: vi.fn(),
      rateMove,
      topMoves: vi.fn().mockReturnValue([]),
    };
    const ops = createWasmCoachOps(engine);
    const result = await ops.rateMove(stubQuery(), emptyBoard());
    expect(result).toEqual({ playerValue: 10, bestValue: 25 });
  });

  it('lets a WASM throw propagate as a rejected promise', async () => {
    const rateMove = vi.fn().mockImplementation(() => {
      throw new Error('rateMove failed: a tuck the move list never lists');
    });
    const engine: AnalysisEngine = {
      bestMove: vi.fn(),
      rateMove,
      topMoves: vi.fn().mockReturnValue([]),
    };
    const ops = createWasmCoachOps(engine);
    await expect(ops.rateMove(stubQuery(), emptyBoard())).rejects.toThrow(/tuck/);
  });

  it('memoizes: the same query and board only calls the engine once', async () => {
    const rateMove = vi.fn().mockReturnValue({ playerValue: 10, bestValue: 25 });
    const engine: AnalysisEngine = {
      bestMove: vi.fn(),
      rateMove,
      topMoves: vi.fn().mockReturnValue([]),
    };
    const ops = createWasmCoachOps(engine);
    await ops.rateMove(stubQuery(), emptyBoard());
    await ops.rateMove(stubQuery(), emptyBoard());
    expect(rateMove).toHaveBeenCalledTimes(1);
  });

  it("grades the engine's own first choice at no loss, whatever the quick read says", async () => {
    // The O flat against the left wall: the engine's #1, and what was played.
    const played = emptyBoard();
    for (const row of [18, 19]) for (const col of [0, 1]) played[row][col] = 1;
    const topMoves = vi.fn().mockReturnValue([
      { firstPlacement: [0, -4, 18], playoutScore: 40, breakdown: {} },
      { firstPlacement: [0, 0, 18], playoutScore: 5, breakdown: {} },
    ]);
    const rateMove = vi.fn().mockReturnValue({ playerValue: -200, bestValue: 40 });
    const ops = createWasmCoachOps({ bestMove: vi.fn(), rateMove, topMoves });
    const rated = await ops.rateMove(stubQuery(), played);
    expect(rated.bestValue - rated.playerValue).toBe(0);
    expect(rateMove).not.toHaveBeenCalled();
  });

  it('gives a listed move the better of its two values before calling it a miss', async () => {
    const played = emptyBoard();
    for (const row of [18, 19]) for (const col of [0, 1]) played[row][col] = 1;
    const topMoves = vi.fn().mockReturnValue([
      { firstPlacement: [0, 0, 18], playoutScore: 50, breakdown: {} },
      { firstPlacement: [0, -4, 18], playoutScore: 10, breakdown: {} },
    ]);
    const rateMove = vi.fn().mockReturnValue({ playerValue: 45, bestValue: 48 });
    const ops = createWasmCoachOps({ bestMove: vi.fn(), rateMove, topMoves });
    expect(await ops.rateMove(stubQuery(), played)).toEqual({ playerValue: 45, bestValue: 50 });
  });

  it('grades a move off the list at full depth against the best value either search found', async () => {
    const topMoves = vi
      .fn()
      .mockReturnValue([{ firstPlacement: [0, -4, 18], playoutScore: 40, breakdown: {} }]);
    const rateMove = vi.fn().mockReturnValue({ playerValue: 10, bestValue: 25 });
    const ops = createWasmCoachOps({ bestMove: vi.fn(), rateMove, topMoves });
    expect(await ops.rateMove(stubQuery(), emptyBoard())).toEqual({
      playerValue: 10,
      bestValue: 40,
    });
    expect(rateMove.mock.calls[0][0]).toMatchObject({ playoutCount: 49 });
  });
});

describe('createWasmCoachOps.valueBoard', () => {
  it('values a board by its best continuation: the best move rated against itself', async () => {
    const bestMove = vi.fn().mockReturnValue({ resultingBoard: RESULT_ENCODED });
    const rateMove = vi.fn().mockReturnValue({ playerValue: 42, bestValue: 42 });
    const engine: AnalysisEngine = { bestMove, rateMove, topMoves: vi.fn() };
    const ops = createWasmCoachOps(engine);
    const value = await ops.valueBoard(emptyBoard(), 'O', 18, 0, 'X...');
    expect(value).toBe(42);
    expect(rateMove).toHaveBeenCalledWith(
      expect.objectContaining({ nextPiece: null }),
      expect.any(Uint8Array),
    );
  });

  it('returns null when the engine has no legal move for the piece', async () => {
    const bestMove = vi.fn().mockReturnValue({ resultingBoard: null });
    const engine: AnalysisEngine = { bestMove, rateMove: vi.fn(), topMoves: vi.fn() };
    const ops = createWasmCoachOps(engine);
    expect(await ops.valueBoard(emptyBoard(), 'O', 18, 0, 'X...')).toBeNull();
  });

  it('returns null instead of throwing when the engine call fails', async () => {
    const bestMove = vi.fn().mockImplementation(() => {
      throw new Error('engine unreachable');
    });
    const engine: AnalysisEngine = { bestMove, rateMove: vi.fn(), topMoves: vi.fn() };
    const ops = createWasmCoachOps(engine);
    expect(await ops.valueBoard(emptyBoard(), 'O', 18, 0, 'X...')).toBeNull();
  });

  it('memoizes: the same board/piece/level/lines/timeline only calls the engine once', async () => {
    const bestMove = vi.fn().mockReturnValue({ resultingBoard: RESULT_ENCODED });
    const rateMove = vi.fn().mockReturnValue({ playerValue: 42, bestValue: 42 });
    const engine: AnalysisEngine = { bestMove, rateMove, topMoves: vi.fn() };
    const ops = createWasmCoachOps(engine);
    await ops.valueBoard(emptyBoard(), 'O', 18, 0, 'X...');
    await ops.valueBoard(emptyBoard(), 'O', 18, 0, 'X...');
    expect(bestMove).toHaveBeenCalledTimes(1);
    expect(rateMove).toHaveBeenCalledTimes(1);
  });
});
