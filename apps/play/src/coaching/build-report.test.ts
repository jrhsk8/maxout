/**
 * Deep-tests buildCoachReport over a small hand-built game against a stub engine: no WASM, no video
 * decode, real board mechanics for the boards themselves.
 */

import { describe, expect, it } from 'vitest';

import {
  COLS,
  emptyBoard,
  encodeBoard,
  enumerateResting,
  type Grid,
  holes,
  lockAndClear,
  type Piece,
  ROWS,
} from '@trainer/core';

import type { ExtractedPlacement } from '../analysis/index.js';
import { buildCoachReport, type CoachGameInput } from './build-report.js';
import { type CoachEngineOps, type CoachQuery, LENSES } from './index.js';

function fillRows(g: Grid, r0: number, r1: number, cols: number[]): Grid {
  for (let r = r0; r <= r1; r++) for (const c of cols) g[r][c] = 1;
  return g;
}

/** Flattens a Grid into the 200-cell occupancy array ExtractedPlacement stores. */
function flatten(grid: Grid): Uint8Array {
  const out = new Uint8Array(ROWS * COLS);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) out[r * COLS + c] = grid[r][c] ? 1 : 0;
  return out;
}

describe('buildCoachReport', () => {
  it('categorizes a real mistake, excludes a scrambled placement from judged, and reads no-19-play readiness', async () => {
    const before1 = fillRows(emptyBoard(), 19, 19, [0, 1, 2, 3, 4, 6, 7, 8, 9]);
    const playerLanding1 = enumerateResting(before1, 'L').find((p) => {
      const res = lockAndClear(before1, 'L', p);
      return res.cleared === 0 && holes(res.board) > holes(before1);
    })!;
    const bestLanding1 = enumerateResting(before1, 'L').find((p) => {
      const res = lockAndClear(before1, 'L', p);
      return res.cleared === 0 && holes(res.board) <= holes(before1);
    })!;
    const playerAfter1 = lockAndClear(before1, 'L', playerLanding1).board;
    const bestAfter1 = lockAndClear(before1, 'L', bestLanding1).board;

    // Piece 2: a burn the engine had no need to touch (mirrors the unnecessary-burn case).
    const before2 = fillRows(emptyBoard(), 19, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const playerLanding2 = enumerateResting(before2, 'I').find((p) => {
      const res = lockAndClear(before2, 'I', p);
      return res.cleared >= 1 && res.cleared <= 3;
    })!;
    const bestLanding2 = enumerateResting(before2, 'I').find(
      (p) => lockAndClear(before2, 'I', p).cleared === 0,
    )!;
    const player2 = lockAndClear(before2, 'I', playerLanding2);
    const bestAfter2 = lockAndClear(before2, 'I', bestLanding2).board;

    const before3 = fillRows(emptyBoard(), 16, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const landing3 = enumerateResting(before3, 'O')[0];
    const after3 = lockAndClear(before3, 'O', landing3).board;

    const placements: ExtractedPlacement[] = [
      {
        index: 1,
        boardBefore: flatten(before1),
        piece: 'L',
        nextPiece: null,
        level: 18,
        lines: 0,
        score: 0,
        boardAfter: flatten(playerAfter1),
        scoreAfter: 0,
        frame: 0,
      },
      {
        index: 2,
        boardBefore: flatten(before2),
        piece: 'I',
        nextPiece: null,
        level: 18,
        lines: 0,
        score: 0,
        boardAfter: flatten(player2.board),
        scoreAfter: 0,
        frame: 100,
      },
      {
        index: 3,
        boardBefore: flatten(before3),
        piece: 'O',
        nextPiece: null,
        level: 18,
        lines: 0,
        score: 0,
        boardAfter: flatten(after3),
        scoreAfter: 0,
        frame: 200,
      },
    ];

    const known = new Map<string, { best: Grid; playerValue: number; bestValue: number }>();
    const keyFor = (board: Grid, piece: Piece) => `${encodeBoard(board)}|${piece}`;
    known.set(keyFor(before1, 'L'), { best: bestAfter1, playerValue: 0, bestValue: 150 });
    known.set(keyFor(before2, 'I'), { best: bestAfter2, playerValue: 0, bestValue: 150 });
    known.set(keyFor(before3, 'O'), { best: after3, playerValue: 0, bestValue: 0 });

    const ops: CoachEngineOps = {
      async bestBoard(q: CoachQuery) {
        return known.get(keyFor(q.board, q.piece))?.best ?? null;
      },
      async rateMove(q: CoachQuery) {
        const hit = known.get(keyFor(q.board, q.piece));
        if (!hit) throw new Error('unexpected query in test stub');
        return { playerValue: hit.playerValue, bestValue: hit.bestValue };
      },
      async valueBoard() {
        return null;
      },
    };

    const input: CoachGameInput = { label: 'Test game', placements };
    const progressCalls: Array<[number, number]> = [];
    const report = await buildCoachReport(input, LENSES[0], ops, (done, total) =>
      progressCalls.push([done, total]),
    );

    expect(report.evidenceGrade).toBe('none');
    expect(progressCalls[progressCalls.length - 1]).toEqual([3, 3]);

    const piece1 = report.graded.find((g) => g.placement.index === 1)!;
    expect(piece1.tier).toBe('notable');
    expect(piece1.categories).toContain('avoidable hole');
    expect(piece1.scrambled).toBe(false);

    const piece2 = report.graded.find((g) => g.placement.index === 2)!;
    expect(piece2.tier).toBe('notable');
    expect(piece2.categories).toContain('unnecessary burn');
    expect(piece2.scrambled).toBe(true);

    // The scrambled burn is listed for the record but never a judged habit.
    expect(report.judged.map((g) => g.placement.index)).toEqual([1]);
    expect(report.scramble.map((g) => g.placement.index)).toEqual([2]);
    expect(report.studyBoards.map((g) => g.placement.index)).toEqual([1]);
    expect(report.topCategories.map((c) => c.category)).toEqual(['avoidable hole']);

    expect(report.escapes).toHaveLength(1);
    expect(report.escapes[0]).toMatchObject({ pieceIndex: 2, enginePieces: null, playerPieces: 1 });

    expect(report.readiness.at19).toBe(0);
    expect(report.readiness.gap).toBe('no-19-play');
  });

  it('carries the five-tap roster: a landed left-wall longbar reaches the report stats', async () => {
    // A left well: columns 1-9 four high, column 0 open.
    const before = fillRows(emptyBoard(), 16, 19, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const wall = enumerateResting(before, 'I').find((p) => p.rotation === 1 && p.col === 0)!;
    const after = lockAndClear(before, 'I', wall).board;

    const placements: ExtractedPlacement[] = [
      {
        index: 1,
        boardBefore: flatten(before),
        piece: 'I',
        nextPiece: null,
        level: 19,
        lines: 100,
        score: 0,
        boardAfter: flatten(after),
        scoreAfter: 4800,
        frame: 0,
      },
    ];

    const ops: CoachEngineOps = {
      async bestBoard() {
        return after;
      },
      async rateMove() {
        return { playerValue: 150, bestValue: 150 };
      },
      async valueBoard() {
        return null;
      },
    };

    const report = await buildCoachReport({ label: 'Five tap game', placements }, LENSES[0], ops);
    expect(report.fiveTaps.cameUp.whole).toBe(1);
    expect(report.fiveTaps.attempted.whole).toBe(1);
    expect(report.fiveTaps.landed.whole).toBe(1);
    expect(report.fiveTaps.landed.bySegment['19-28']).toBe(1);
  });
});
