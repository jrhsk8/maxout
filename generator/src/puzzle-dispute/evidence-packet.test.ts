/**
 * Checks the one-puzzle dispute interface against an explicit line outside the stored top table.
 */

import { describe, expect, it } from 'vitest';

import {
  applyRestingPlacement,
  boardKey,
  boardMetrics,
  emptyBoard,
  encodeBoard,
  enumerateResting,
  type Grid,
  type Line,
  tagPuzzle,
} from '@trainer/core';
import type { PuzzleReviewPuzzle } from '@trainer/data';

import type { MoveQuery, RateMoveOptions, RateMoveResult } from '../engine/index.js';
import { StackRabbitTransientError } from '../engine/index.js';
import {
  buildPuzzleDisputeEvidence,
  type PuzzleDisputeEngine,
  type PuzzleDisputeSignals,
  type PuzzleDisputeSource,
} from './index.js';

function fixture(
  board = emptyBoard(),
  preferLineClearSpread = false,
): { row: PuzzleReviewPuzzle; disputed: Line; disputedKey: string; storedKey: string } {
  const outcomes = new Map<string, { line: Line; after: Grid }>();
  for (const p1 of enumerateResting(board, 'O')) {
    const board1 = applyRestingPlacement(board, 'O', p1);
    for (const p2 of enumerateResting(board1, 'O')) {
      const after = applyRestingPlacement(board1, 'O', p2);
      const key = boardKey(after);
      if (!outcomes.has(key)) outcomes.set(key, { line: [p1, p2], after });
    }
  }
  const candidates = [...outcomes.values()];
  const clearCount = (candidate: { after: Grid }): number =>
    (board.flat().filter(Boolean).length + 8 - candidate.after.flat().filter(Boolean).length) / 10;
  const stored = preferLineClearSpread
    ? [...candidates].sort((a, b) => clearCount(a) - clearCount(b))[0]!
    : candidates[0]!;
  const disputed = preferLineClearSpread
    ? [...candidates].sort((a, b) => clearCount(b) - clearCount(a))[0]!
    : candidates[1]!;
  const storedKey = boardKey(stored.after);
  const disputedKey = boardKey(disputed.after);
  const entry = {
    rot1: stored.line[0].rotation,
    col1: stored.line[0].col,
    rot2: stored.line[1].rotation,
    col2: stored.line[1].col,
    score: 100,
    boardKey: storedKey,
  };
  return {
    row: {
      id: 'puzzle-42',
      number: 42,
      board: encodeBoard(board),
      piece1: 'O',
      piece2: 'O',
      optimalLine: stored.line,
      optimalMetrics: boardMetrics(stored.after),
      glicko: { rating: 1400, deviation: 350, volatility: 0.06 },
      createdAt: '2026-01-01T00:00:00.000Z',
      colors: '0'.repeat(200),
      combos: { entries: [entry], total: outcomes.size },
      tags: tagPuzzle(board, 'O', 'O', entry, { entries: [entry], total: outcomes.size }),
      markers: [],
      acceptCount: 1,
      margin: 0,
      active: true,
    },
    disputed: disputed.line,
    disputedKey,
    storedKey,
  };
}

function source(row: PuzzleReviewPuzzle, signals: PuzzleDisputeSignals): PuzzleDisputeSource {
  return {
    async loadReview(number) {
      return number === row.number ? { puzzle: row, signals } : null;
    },
  };
}

function engine(storedKey: string, disputedKey: string): PuzzleDisputeEngine {
  return {
    async getBestMove(_query: MoveQuery) {
      return null;
    },
    async rateMove(
      _query: MoveQuery,
      playerBoardAfter: Grid,
      _options?: RateMoveOptions,
    ): Promise<RateMoveResult> {
      const key = boardKey(playerBoardAfter);
      const playerValue = key === disputedKey ? 20 : key === storedKey ? 10 : 0;
      return { playerValue, bestValue: 20 };
    },
  };
}

describe('buildPuzzleDisputeEvidence', () => {
  it('compares an explicit line directly even when the stored table omits it', async () => {
    const { row, disputed, disputedKey, storedKey } = fixture();
    row.optimalMetrics = {
      holes: row.optimalMetrics.holes,
      bumpiness: row.optimalMetrics.bumpiness,
      maxHeight: row.optimalMetrics.maxHeight,
      aggregateHeight: row.optimalMetrics.aggregateHeight,
      columnHeights: row.optimalMetrics.columnHeights,
    };
    const result = await buildPuzzleDisputeEvidence(
      { number: 42, disputedLine: disputed },
      source(row, { attempts: [], stars: [1, 2], reports: [] }),
      engine(storedKey, disputedKey),
    );

    expect(result.packet).toMatchObject({
      schemaVersion: 1,
      readOnly: true,
      puzzleSnapshot: row,
      puzzle: {
        id: 'puzzle-42',
        number: 42,
        board: row.board,
        piece1: 'O',
        piece2: 'O',
        active: true,
      },
      disputedLine: { source: 'explicit', line: disputed },
      technical: { status: 'pass' },
      familyRule: { status: 'inconclusive', reason: expect.stringContaining('Legacy') },
      compatibility: { status: 'legacy-unavailable' },
      stored: {
        outcomeKey: storedKey,
        resultingBoard: storedKey,
        storedRank: 1,
        storedScore: 100,
        currentRank: expect.any(Number),
        currentScore: expect.any(Number),
        currentValue: 10,
      },
      disputed: {
        outcomeKey: disputedKey,
        resultingBoard: disputedKey,
        storedRank: null,
        storedScore: null,
        currentRank: expect.any(Number),
        currentScore: expect.any(Number),
        currentValue: 20,
      },
      currentRanking: {
        status: 'measured',
        total: expect.any(Number),
        disputedRank: expect.any(Number),
      },
      deeper: { status: 'measured', disputedMinusStored: 10 },
      paired: { status: 'measured', disputedWins: 0, games: 16, meanDiff: 0 },
      classification: 'needs-owner-review',
    });
    expect(result.markdown).toContain('# Puzzle #42 dispute evidence');
    expect(result.markdown).toContain('Explicit disputed line');
    expect(result.markdown).toContain('Starting board');
    expect(result.markdown).toContain('Legacy row has no family proof');
    expect(result.markdown).toContain('Needs a person to look at it');
  });

  it('recovers the strongest repeated alternative from distinct players', async () => {
    const { row, disputed, disputedKey, storedKey } = fixture();
    const other = [
      { rotation: disputed[0].rotation, col: disputed[0].col, row: disputed[0].row },
      { rotation: disputed[1].rotation, col: disputed[1].col, row: disputed[1].row },
    ] as const;
    const result = await buildPuzzleDisputeEvidence(
      { number: 42 },
      source(row, {
        attempts: [
          {
            id: 'a1',
            playerId: 'p1',
            line: disputed,
            solved: false,
            score: 30,
            createdAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'a2',
            playerId: 'p2',
            line: other,
            solved: false,
            score: 31,
            createdAt: '2026-01-02T00:00:00.000Z',
          },
          {
            id: 'a3',
            playerId: 'p1',
            line: disputed,
            solved: false,
            score: 32,
            createdAt: '2026-01-03T00:00:00.000Z',
          },
          {
            id: 'stored',
            playerId: 'p3',
            line: row.optimalLine,
            solved: true,
            score: 100,
            createdAt: '2026-01-04T00:00:00.000Z',
          },
        ],
        stars: [1, 1, 3],
        reports: [
          {
            id: 'flag-1',
            action: 'flag',
            comment: 'expected another line',
            createdAt: '2026-01-05T00:00:00.000Z',
          },
        ],
      }),
      engine(storedKey, disputedKey),
    );

    expect(result.packet).toMatchObject({
      disputedLine: { source: 'attempts', line: disputed, attempts: 3, players: 2 },
      playerSignals: {
        attempts: { total: 4, complete: 4, distinctPlayers: 3, solved: 1 },
        stars: { count: 3, average: 5 / 3, distribution: { '1': 2, '3': 1 } },
        reports: { count: 1, flags: 1, culls: 0 },
        alternatives: [
          expect.objectContaining({ attempts: 3, players: 2, solved: 0, averageScore: 31 }),
        ],
      },
    });
    expect(result.markdown).toContain('Recovered disputed line');
    expect(result.markdown).toContain('3 attempts from 2 players');
  });

  it('names technical failures and skips ranking work for an unsound row', async () => {
    const { row, disputed } = fixture();
    row.combos!.total += 1;
    let engineCalls = 0;
    const unavailable: PuzzleDisputeEngine = {
      async getBestMove() {
        engineCalls++;
        throw new Error('engine must not run');
      },
      async rateMove() {
        engineCalls++;
        throw new Error('engine must not run');
      },
    };

    const result = await buildPuzzleDisputeEvidence(
      { number: 42, disputedLine: disputed },
      source(row, { attempts: [], stars: [], reports: [] }),
      unavailable,
    );

    expect(result.packet).toMatchObject({
      technical: {
        status: 'fail',
        checks: expect.arrayContaining([
          expect.objectContaining({
            name: 'outcome-coverage',
            status: 'fail',
            detail: expect.stringContaining('stored total'),
          }),
        ]),
      },
      currentRanking: { status: 'inconclusive' },
      classification: 'technical-record-failure',
    });
    expect(engineCalls).toBe(0);
  });

  it('retains an engine transport failure as inconclusive evidence', async () => {
    const { row, disputed } = fixture();
    const reset: PuzzleDisputeEngine = {
      async getBestMove() {
        throw new StackRabbitTransientError('get-move-cpp', 'socket reset');
      },
      async rateMove() {
        throw new StackRabbitTransientError('rate-move-cpp', 'socket reset');
      },
    };

    const result = await buildPuzzleDisputeEvidence(
      { number: 42, disputedLine: disputed },
      source(row, { attempts: [], stars: [], reports: [] }),
      reset,
    );

    expect(result.packet).toMatchObject({
      technical: { status: 'pass' },
      currentRanking: { status: 'inconclusive', reason: expect.stringContaining('socket reset') },
      deeper: { status: 'inconclusive' },
      paired: { status: 'inconclusive' },
      classification: 'inconclusive',
    });
  });

  it('calls an objectively winning disputed line an evaluation failure', async () => {
    const board = emptyBoard();
    for (let col = 0; col < 8; col++) board[19]![col] = 1;
    const { row, disputed, disputedKey, storedKey } = fixture(board, true);

    const result = await buildPuzzleDisputeEvidence(
      { number: 42, disputedLine: disputed },
      source(row, { attempts: [], stars: [], reports: [] }),
      engine(storedKey, disputedKey),
    );

    expect(result.packet.paired).toMatchObject({
      status: 'measured',
      disputedWins: 16,
      games: 16,
    });
    expect(result.packet.classification).toBe('puzzle-evaluation-failure');
  });

  it('keeps a review without a recoverable disputed line inconclusive', async () => {
    const { row, disputed, disputedKey, storedKey } = fixture();

    const result = await buildPuzzleDisputeEvidence(
      { number: 42 },
      source(row, {
        attempts: [
          {
            id: 'only-once',
            playerId: 'p1',
            line: disputed,
            solved: false,
            score: 20,
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        stars: [],
        reports: [],
      }),
      engine(storedKey, disputedKey),
    );

    expect(result.packet).toMatchObject({
      disputedLine: null,
      disputed: null,
      currentRanking: { status: 'inconclusive' },
      classification: 'inconclusive',
    });
    expect(result.markdown).toContain('No valid disputed line');
  });

  it('reports malformed stored data as a technical failure without running the engine', async () => {
    const { row, disputed } = fixture();
    row.board = 'bad';
    let engineCalls = 0;
    const unavailable: PuzzleDisputeEngine = {
      async getBestMove() {
        engineCalls++;
        return null;
      },
      async rateMove() {
        engineCalls++;
        return { playerValue: 0, bestValue: 0 };
      },
    };

    const result = await buildPuzzleDisputeEvidence(
      { number: 42, disputedLine: disputed },
      source(row, { attempts: [], stars: [], reports: [] }),
      unavailable,
    );

    expect(result.packet).toMatchObject({
      technical: {
        status: 'fail',
        checks: expect.arrayContaining([
          expect.objectContaining({ name: 'board-encoding', status: 'fail' }),
        ]),
      },
      stored: null,
      disputed: null,
      classification: 'technical-record-failure',
    });
    expect(engineCalls).toBe(0);
  });

  it('emits byte-stable structured and Markdown evidence', async () => {
    const { row, disputed, disputedKey, storedKey } = fixture();
    const request = { number: 42, disputedLine: disputed };
    const signals = { attempts: [], stars: [2, 1], reports: [] };

    const first = await buildPuzzleDisputeEvidence(
      request,
      source(row, signals),
      engine(storedKey, disputedKey),
    );
    const second = await buildPuzzleDisputeEvidence(
      request,
      source(row, signals),
      engine(storedKey, disputedKey),
    );

    expect(JSON.stringify(second.packet)).toBe(JSON.stringify(first.packet));
    expect(second.markdown).toBe(first.markdown);
  });
});
