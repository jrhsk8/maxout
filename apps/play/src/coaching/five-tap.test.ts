/** Checks the five-tap detector on hand-built placements. */

import { describe, expect, it } from 'vitest';

import {
  emptyBoard,
  type Grid,
  lockAndClear,
  type Piece,
  type RestingPlacement,
} from '@trainer/core';

import { fiveTapRead, fiveTapStats } from './five-tap.js';
import type { CoachPlacement, GradedPlacement, PieceExecution } from './model.js';
import { sessionTrends } from './trends.js';

function fillRows(g: Grid, r0: number, r1: number, cols: number[]): Grid {
  for (let r = r0; r <= r1; r++) for (const c of cols) g[r][c] = 1;
  return g;
}

function leftWellBoard(): Grid {
  return fillRows(emptyBoard(), 16, 19, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
}

/**
 * Hand-builds a graded longbar placement over `before` with the given player and best landings, at
 * `level`.
 */
function makeGraded(args: {
  index?: number;
  before: Grid;
  playerLanding: RestingPlacement | null;
  bestLanding: RestingPlacement;
  level?: number;
  piece?: Piece;
}): GradedPlacement {
  const piece = args.piece ?? 'I';
  const afterPlayer = args.playerLanding
    ? lockAndClear(args.before, piece, args.playerLanding).board
    : args.before;
  const afterBest = lockAndClear(args.before, piece, args.bestLanding).board;
  const placement: CoachPlacement = {
    index: args.index ?? 1,
    boardBefore: args.before,
    piece,
    nextPiece: null,
    level: args.level ?? 19,
    lines: 0,
    score: 0,
    boardAfter: afterPlayer,
    scoreAfter: 0,
    spawnT: 0,
  };
  return {
    placement,
    boardBefore: args.before,
    boardAfterPlayer: afterPlayer,
    playerLanding: args.playerLanding,
    playerCleared: args.playerLanding
      ? lockAndClear(args.before, piece, args.playerLanding).cleared
      : 0,
    bestLanding: args.bestLanding,
    boardAfterBest: afterBest,
    bestCleared: lockAndClear(args.before, piece, args.bestLanding).cleared,
    loss: 0,
    lossCapped: false,
    gradeNote: null,
    tier: null,
    categories: [],
    wellKill: null,
    attribution: null,
    attributionWhy: null,
    scrambled: false,
  };
}

/** A piece's execution record carrying only the given tap bursts. */
function makeExec(index: number, bursts: PieceExecution['bursts']): PieceExecution {
  return { index, presses: [], bursts, displayHz: null, maxTap: 0, dly: null, idleTailMs: 0 };
}

// The vertical longbar orientation index in @trainer/core (flat is 0).
const VERTICAL = 1;
const WALL: RestingPlacement = { rotation: VERTICAL, row: 16, col: 0 };

describe('fiveTapRead', () => {
  it('reads landed when the bar locked flat against the left wall', () => {
    const g = makeGraded({ before: leftWellBoard(), playerLanding: WALL, bestLanding: WALL });
    expect(fiveTapRead(g, makeExec(1, []))).toBe('landed');
  });

  it('reads locked short when the bar stood vertical one or two columns off the wall', () => {
    // Four taps when it needed five, so the well is covered.
    const g = makeGraded({
      before: leftWellBoard(),
      playerLanding: { rotation: VERTICAL, row: 12, col: 1 },
      bestLanding: WALL,
    });
    expect(fiveTapRead(g, makeExec(1, []))).toBe('locked-short');
  });

  it('reads bailed only when the press record and the lock position agree', () => {
    const flatLeft: RestingPlacement = { rotation: 0, row: 15, col: 0 };
    const g = makeGraded({ before: leftWellBoard(), playerLanding: flatLeft, bestLanding: WALL });
    expect(fiveTapRead(g, makeExec(1, [{ direction: 'left', taps: 4, hz: 12 }]))).toBe('bailed');
    expect(fiveTapRead(g, makeExec(1, []))).toBe('declined');
  });

  it('reads declined when the bar went somewhere else entirely, even with left presses', () => {
    const flatMid: RestingPlacement = { rotation: 0, row: 15, col: 4 };
    const g = makeGraded({ before: leftWellBoard(), playerLanding: flatMid, bestLanding: WALL });
    expect(fiveTapRead(g, makeExec(1, [{ direction: 'left', taps: 4, hz: 12 }]))).toBe('declined');
  });

  it('stays silent when the best placement is not the left wall, or the piece is not the longbar', () => {
    const elsewhere = makeGraded({
      before: leftWellBoard(),
      playerLanding: { rotation: 0, row: 15, col: 4 },
      bestLanding: { rotation: 0, row: 15, col: 3 },
    });
    expect(fiveTapRead(elsewhere, makeExec(1, []))).toBeNull();

    const notBar = makeGraded({
      before: leftWellBoard(),
      piece: 'J',
      playerLanding: { rotation: 1, row: 13, col: 1 },
      bestLanding: { rotation: 1, row: 13, col: 1 },
    });
    expect(fiveTapRead(notBar, makeExec(1, []))).toBeNull();
  });
});

describe('fiveTapStats', () => {
  it('counts came up, attempted, and landed per segment', () => {
    // Three opportunities: a pre-transition hit, a 19-28 locked-short miss, and a 19-28 declined
    // one.
    const graded = [
      makeGraded({
        index: 1,
        before: leftWellBoard(),
        playerLanding: WALL,
        bestLanding: WALL,
        level: 18,
      }),
      makeGraded({
        index: 2,
        before: leftWellBoard(),
        playerLanding: { rotation: VERTICAL, row: 12, col: 2 },
        bestLanding: WALL,
        level: 19,
      }),
      makeGraded({
        index: 3,
        before: leftWellBoard(),
        playerLanding: { rotation: 0, row: 15, col: 4 },
        bestLanding: WALL,
        level: 22,
      }),
    ];
    const execs = graded.map((g) => makeExec(g.placement.index, []));
    const stats = fiveTapStats(graded, execs);

    expect(stats.cameUp.whole).toBe(3);
    expect(stats.attempted.whole).toBe(2);
    expect(stats.landed.whole).toBe(1);

    expect(stats.cameUp.bySegment['pre-transition']).toBe(1);
    expect(stats.landed.bySegment['pre-transition']).toBe(1);
    expect(stats.cameUp.bySegment['19-28']).toBe(2);
    expect(stats.attempted.bySegment['19-28']).toBe(1);
    expect(stats.landed.bySegment['19-28']).toBe(0);
    // No placements at 29+ at all: blank, not zero.
    expect(stats.cameUp.bySegment['29+']).toBeNull();
  });

  it('feeds the session trend as landed over attempts, ignoring declined chances', () => {
    // One landed, one locked short, one declined: 50% of the two attempts.
    const graded = [
      makeGraded({ index: 1, before: leftWellBoard(), playerLanding: WALL, bestLanding: WALL }),
      makeGraded({
        index: 2,
        before: leftWellBoard(),
        playerLanding: { rotation: VERTICAL, row: 12, col: 1 },
        bestLanding: WALL,
      }),
      makeGraded({
        index: 3,
        before: leftWellBoard(),
        playerLanding: { rotation: 0, row: 15, col: 4 },
        bestLanding: WALL,
      }),
    ];
    const execs = graded.map((g) => makeExec(g.placement.index, []));
    const trends = sessionTrends([{ number: 1, graded, execs, escapes: [] }]);
    expect(trends.whole.fiveTapRatePct).toBe(50);
  });
});
