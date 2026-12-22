/**
 * Checks the well-access gate: a board presenting a well the bar cannot enter at the slowest input
 * speed is rejected, on the start board and on the stored optimal's outcome board, and the check
 * always runs at the DAS timeline even when the valuation timeline is faster.
 */
import { describe, expect, it } from 'vitest';

import { applyPlacement, emptyBoard, emptyColorGrid, type Grid } from '@trainer/core';

import type { EngineMove, MoveQuery, RateMoveResult } from '../engine/client.js';
import type { Candidate } from '../selfplay/board-source.js';
import { DAS_SPEED_TIMELINE } from './combo.js';
import { assemblePuzzle, type GeneratorEngine } from './generate.js';
import { unreachableWellAtSpeed } from './well-access.js';

/** A canon right well: columns 0-8 filled four rows deep, column 9 open. */
function wellBoard(): Grid {
  const board = emptyBoard();
  for (let r = 16; r < 20; r++) for (let c = 0; c < 9; c++) board[r][c] = 1;
  return board;
}

/** A 9-wide floor two tall: no well anywhere. */
function noWellBoard(): Grid {
  const board = emptyBoard();
  for (let r = 18; r < 20; r++) for (let c = 0; c < 9; c++) board[r][c] = 1;
  return board;
}

/** An engine that says a longbar can't get in on DAS. */
function barRefusingEngine(): GeneratorEngine {
  return {
    async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
      return {
        rotation: 0,
        x: 0,
        y: 0,
        board: applyPlacement(query.board, query.currentPiece, { rotation: 0, col: 0 }),
        totalValue: 100,
      };
    },
    async rateMove(query: MoveQuery, after: Grid): Promise<RateMoveResult> {
      if (query.currentPiece === 'I' && query.inputFrameTimeline === DAS_SPEED_TIMELINE) {
        throw new Error('player move not found');
      }
      let v = 0;
      for (let r = 0; r < after.length; r++)
        for (let c = 0; c < after[r].length; c++) if (after[r][c]) v += r;
      return { playerValue: v, bestValue: 0 };
    },
  };
}

function permissiveEngine(): GeneratorEngine {
  return {
    async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
      return {
        rotation: 0,
        x: 0,
        y: 0,
        board: applyPlacement(query.board, query.currentPiece, { rotation: 0, col: 0 }),
        totalValue: 100,
      };
    },
    async rateMove(_query: MoveQuery, after: Grid): Promise<RateMoveResult> {
      let v = 0;
      for (let r = 0; r < after.length; r++)
        for (let c = 0; c < after[r].length; c++) if (after[r][c]) v += r;
      return { playerValue: v, bestValue: 0 };
    },
  };
}

const candidateOn = (board: Grid): Candidate => ({
  board,
  colors: emptyColorGrid(),
  currentPiece: 'O',
  nextPiece: 'O',
  level: 18,
  lines: 0,
});

describe('unreachableWellAtSpeed', () => {
  it('names the well the bar cannot enter at DAS speed', async () => {
    expect(await unreachableWellAtSpeed(barRefusingEngine(), wellBoard(), 18, 0)).toBe(9);
  });

  it('passes a board with no well without any engine dependence', async () => {
    expect(await unreachableWellAtSpeed(barRefusingEngine(), noWellBoard(), 18, 0)).toBeNull();
  });

  it('passes a well the engine can path at DAS speed', async () => {
    expect(await unreachableWellAtSpeed(permissiveEngine(), wellBoard(), 18, 0)).toBeNull();
  });

  it('propagates a transport error instead of calling it unreachable', async () => {
    const flaky: GeneratorEngine = {
      ...permissiveEngine(),
      async rateMove() {
        throw new Error('engine rate-move-cpp returned HTTP 500');
      },
    };
    await expect(unreachableWellAtSpeed(flaky, wellBoard(), 18, 0)).rejects.toThrow('HTTP 500');
  });
});

describe('assemblePuzzle well-access gate', () => {
  it('rejects a candidate whose start-board well is DAS-unreachable', async () => {
    const result = await assemblePuzzle(barRefusingEngine(), candidateOn(wellBoard()));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('well-unreachable-at-speed');
  });

  it('accepts the same board when the well is honestly usable', async () => {
    const result = await assemblePuzzle(permissiveEngine(), candidateOn(wellBoard()));
    expect(result.ok).toBe(true);
  });
});
