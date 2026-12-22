/** Checks the coaching core's pure logic. */

import { describe, expect, it } from 'vitest';

import {
  emptyBoard,
  enumerateResting,
  type Grid,
  hasNoAccommodation,
  holes,
  lockAndClear,
  maneuver,
  type Piece,
  type RestingPlacement,
  ROWS,
  singlePieceDependencies,
} from '@trainer/core';

import type { ExecSample } from '../capture/index.js';
import {
  attribute,
  categorize,
  type CoachEngineOps,
  type CoachPlacement,
  type CoachQuery,
  DANGER_HEIGHT,
  escapeBenchmark,
  type EscapeIncident,
  gameStats,
  type GradedPlacement,
  gradeGame,
  headline,
  LATE_DLY,
  LENSES,
  MANEUVER_VALUED_NOTE,
  markScramble,
  NO_LOOKAHEAD_NOTE,
  NTSC_HZ,
  type PieceExecution,
  pieceExecutions,
  pressEdges,
  READY_19_HZ,
  READY_QUALITY_DRIFT,
  READY_SHARE,
  speedReadinessData,
  type Tier,
  TRANSITION_WINDOW,
  trendWord,
  wellState,
  YARDSTICK_LINES,
} from './index.js';

function fillRows(g: Grid, r0: number, r1: number, cols: number[]): Grid {
  for (let r = r0; r <= r1; r++) for (const c of cols) g[r][c] = 1;
  return g;
}

/**
 * A hand-built GradedPlacement, pre-graded (loss above the tier floor), for exercising
 * categorize/markScramble directly without a real engine.
 */
function makeGraded(args: {
  index?: number;
  piece: Piece;
  boardBefore: Grid;
  playerLanding: RestingPlacement;
  boardAfterPlayer: Grid;
  playerCleared: number;
  bestLanding: RestingPlacement;
  boardAfterBest: Grid;
  bestCleared: number;
}): GradedPlacement {
  const placement: CoachPlacement = {
    index: args.index ?? 1,
    boardBefore: args.boardBefore,
    piece: args.piece,
    nextPiece: null,
    level: 18,
    lines: 0,
    score: 0,
    boardAfter: args.boardAfterPlayer,
    scoreAfter: 0,
    spawnT: 0,
  };
  return {
    placement,
    boardBefore: args.boardBefore,
    boardAfterPlayer: args.boardAfterPlayer,
    playerLanding: args.playerLanding,
    playerCleared: args.playerCleared,
    bestLanding: args.bestLanding,
    boardAfterBest: args.boardAfterBest,
    bestCleared: args.bestCleared,
    loss: 50,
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

/**
 * A PieceExecution with every leg blank, overridable, for driving attribute and speedReadinessData
 * without a real capture track.
 */
function makeExec(over: Partial<PieceExecution> = {}): PieceExecution {
  return {
    index: 0,
    presses: [],
    bursts: [],
    displayHz: null,
    maxTap: 0,
    dly: null,
    idleTailMs: 0,
    ...over,
  };
}

function statGraded(over: {
  index?: number;
  level?: number;
  lines?: number;
  piece?: Piece;
  playerCleared?: number;
  boardBefore?: Grid;
  boardAfterPlayer?: Grid;
  tier?: Tier | null;
  loss?: number | null;
  lossCapped?: boolean;
}): GradedPlacement {
  const boardBefore = over.boardBefore ?? emptyBoard();
  const boardAfterPlayer = over.boardAfterPlayer ?? boardBefore;
  const placement: CoachPlacement = {
    index: over.index ?? 0,
    boardBefore,
    piece: over.piece ?? 'O',
    nextPiece: null,
    level: over.level ?? 18,
    lines: over.lines ?? 0,
    score: 0,
    boardAfter: boardAfterPlayer,
    scoreAfter: 0,
    spawnT: 0,
  };
  return {
    placement,
    boardBefore,
    boardAfterPlayer,
    playerLanding: null,
    playerCleared: over.playerCleared ?? 0,
    bestLanding: null,
    boardAfterBest: null,
    bestCleared: 0,
    loss: over.loss ?? null,
    lossCapped: over.lossCapped ?? false,
    gradeNote: null,
    tier: over.tier ?? null,
    categories: [],
    wellKill: null,
    attribution: null,
    attributionWhy: null,
    scrambled: false,
  };
}

describe('categorize', () => {
  it('fires covered the well (roofed) when the player buries the established well and the engine keeps it open', () => {
    // A standard right well: columns 0-8 stacked 3 high, column 9 open.
    const before = fillRows(emptyBoard(), 17, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const playerLanding = enumerateResting(before, 'J').find((p) => {
      const res = lockAndClear(before, 'J', p);
      return res.cleared === 0 && wellState(res.board, 9) === 'roofed';
    })!;
    const bestLanding = enumerateResting(before, 'J').find((p) => {
      const res = lockAndClear(before, 'J', p);
      return res.cleared === 0 && wellState(res.board, 9) === 'open';
    })!;
    expect(playerLanding).toBeDefined();
    expect(bestLanding).toBeDefined();
    const g = makeGraded({
      piece: 'J',
      boardBefore: before,
      playerLanding,
      boardAfterPlayer: lockAndClear(before, 'J', playerLanding).board,
      playerCleared: 0,
      bestLanding,
      boardAfterBest: lockAndClear(before, 'J', bestLanding).board,
      bestCleared: 0,
    });
    categorize(g, 9);
    expect(g.categories).toContain('covered the well');
    expect(g.wellKill).toBe('roofed');
  });

  it('fires covered the well (filled) when the player burns the well down to a solid bottom', () => {
    const before = fillRows(emptyBoard(), 17, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const playerLanding = enumerateResting(before, 'I').find((p) => {
      if (p.col !== 9) return false;
      const res = lockAndClear(before, 'I', p);
      return res.cleared > 0 && res.cleared < 4 && wellState(res.board, 9) === 'filled';
    })!;
    const bestLanding = enumerateResting(before, 'I').find((p) => {
      const res = lockAndClear(before, 'I', p);
      return res.cleared === 0 && wellState(res.board, 9) === 'open';
    })!;
    expect(playerLanding).toBeDefined();
    expect(bestLanding).toBeDefined();
    const playerResult = lockAndClear(before, 'I', playerLanding);
    const g = makeGraded({
      piece: 'I',
      boardBefore: before,
      playerLanding,
      boardAfterPlayer: playerResult.board,
      playerCleared: playerResult.cleared,
      bestLanding,
      boardAfterBest: lockAndClear(before, 'I', bestLanding).board,
      bestCleared: 0,
    });
    categorize(g, 9);
    expect(g.categories).toContain('covered the well');
    expect(g.wellKill).toBe('filled');
  });

  it('fires missed tetris when the engine cashes 4 lines the player left on the table', () => {
    // Columns 0-8 stacked 4 high: a real tetris-ready well at column 9.
    const before = fillRows(emptyBoard(), 16, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const bestLanding = enumerateResting(before, 'I').find(
      (p) => lockAndClear(before, 'I', p).cleared === 4,
    )!;
    const playerLanding = enumerateResting(before, 'I').find(
      (p) => lockAndClear(before, 'I', p).cleared === 0,
    )!;
    expect(bestLanding).toBeDefined();
    expect(playerLanding).toBeDefined();
    const g = makeGraded({
      piece: 'I',
      boardBefore: before,
      playerLanding,
      boardAfterPlayer: lockAndClear(before, 'I', playerLanding).board,
      playerCleared: 0,
      bestLanding,
      boardAfterBest: lockAndClear(before, 'I', bestLanding).board,
      bestCleared: 4,
    });
    categorize(g, null);
    expect(g.categories).toContain('missed tetris');
  });

  it('fires unnecessary burn when the player clears a few lines the engine had no need to touch', () => {
    const before = fillRows(emptyBoard(), 19, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const playerLanding = enumerateResting(before, 'I').find((p) => {
      const res = lockAndClear(before, 'I', p);
      return res.cleared >= 1 && res.cleared <= 3;
    })!;
    const bestLanding = enumerateResting(before, 'I').find(
      (p) => lockAndClear(before, 'I', p).cleared === 0,
    )!;
    expect(playerLanding).toBeDefined();
    expect(bestLanding).toBeDefined();
    const playerResult = lockAndClear(before, 'I', playerLanding);
    const g = makeGraded({
      piece: 'I',
      boardBefore: before,
      playerLanding,
      boardAfterPlayer: playerResult.board,
      playerCleared: playerResult.cleared,
      bestLanding,
      boardAfterBest: lockAndClear(before, 'I', bestLanding).board,
      bestCleared: 0,
    });
    categorize(g, null);
    expect(g.categories).toContain('unnecessary burn');
  });

  it('fires avoidable hole when the player buries a clean notch the engine would have filled', () => {
    // A 1-deep notch at column 5; every other column stands at height 1.
    const before = fillRows(emptyBoard(), 19, 19, [0, 1, 2, 3, 4, 6, 7, 8, 9]);
    expect(hasNoAccommodation(before, 'L')).toBe(false);
    const playerLanding = enumerateResting(before, 'L').find((p) => {
      const res = lockAndClear(before, 'L', p);
      return res.cleared === 0 && holes(res.board) > holes(before);
    })!;
    const bestLanding = enumerateResting(before, 'L').find((p) => {
      const res = lockAndClear(before, 'L', p);
      return res.cleared === 0 && holes(res.board) <= holes(before);
    })!;
    expect(playerLanding).toBeDefined();
    expect(bestLanding).toBeDefined();
    const g = makeGraded({
      piece: 'L',
      boardBefore: before,
      playerLanding,
      boardAfterPlayer: lockAndClear(before, 'L', playerLanding).board,
      playerCleared: 0,
      bestLanding,
      boardAfterBest: lockAndClear(before, 'L', bestLanding).board,
      bestCleared: 0,
    });
    categorize(g, null);
    expect(g.categories).toContain('avoidable hole');
  });

  it('never fires avoidable hole when no placement of the piece has a clean home (the accommodation guard)', () => {
    // An S can't go anywhere on a flat board without making a hole.
    const before = emptyBoard();
    expect(hasNoAccommodation(before, 'S')).toBe(true);
    const playerLanding = enumerateResting(before, 'S')[0];
    const afterPlayer = lockAndClear(before, 'S', playerLanding).board;
    expect(holes(afterPlayer)).toBeGreaterThan(holes(before));
    const g = makeGraded({
      piece: 'S',
      boardBefore: before,
      playerLanding,
      boardAfterPlayer: afterPlayer,
      playerCleared: 0,
      bestLanding: playerLanding,
      boardAfterBest: before,
      bestCleared: 0,
    });
    categorize(g, null);
    expect(g.categories).not.toContain('avoidable hole');
  });

  it('fires built a dependency when the player leaves a single-piece notch the engine avoided, off the well column', () => {
    const before = fillRows(emptyBoard(), 19, 19, [0, 1, 2, 3, 5, 6, 7, 8, 9]);
    const beforeDeps = new Set(singlePieceDependencies(before).map((d) => `${d.piece}@${d.col}`));
    const newDepCount = (after: Grid) =>
      singlePieceDependencies(after).filter((d) => !beforeDeps.has(`${d.piece}@${d.col}`)).length;

    let player: RestingPlacement | null = null;
    let best: RestingPlacement | null = null;
    for (const p of enumerateResting(before, 'J')) {
      const res = lockAndClear(before, 'J', p);
      if (res.cleared !== 0) continue;
      const added = newDepCount(res.board);
      if (added > 0 && !player) player = p;
      if (added === 0 && !best) best = p;
      if (player && best) break;
    }
    expect(player).not.toBeNull();
    expect(best).not.toBeNull();
    const g = makeGraded({
      piece: 'J',
      boardBefore: before,
      playerLanding: player!,
      boardAfterPlayer: lockAndClear(before, 'J', player!).board,
      playerCleared: 0,
      bestLanding: best!,
      boardAfterBest: lockAndClear(before, 'J', best!).board,
      bestCleared: 0,
    });
    categorize(g, null);
    expect(g.categories).toContain('built a dependency');
  });

  it('fires missed tuck or spin when the engine only reaches its landing with a maneuver', () => {
    // A ledge over columns 4-7: the pocket beneath it is tuck-only.
    const before = fillRows(emptyBoard(), 19, 19, [4, 5, 6, 7]);
    for (let c = 4; c <= 7; c++) before[10][c] = 1;
    const bestLanding = enumerateResting(before, 'J').find(
      (p) => maneuver(before, 'J', p) !== 'hard-drop',
    )!;
    expect(bestLanding).toBeDefined();
    const playerLanding = enumerateResting(before, 'J').find(
      (p) => maneuver(before, 'J', p) === 'hard-drop',
    )!;
    expect(playerLanding).toBeDefined();
    const g = makeGraded({
      piece: 'J',
      boardBefore: before,
      playerLanding,
      boardAfterPlayer: lockAndClear(before, 'J', playerLanding).board,
      playerCleared: 0,
      bestLanding,
      boardAfterBest: lockAndClear(before, 'J', bestLanding).board,
      bestCleared: 0,
    });
    categorize(g, null);
    expect(g.categories).toContain('missed tuck or spin');
  });

  it('falls back to better shape when no named habit fires', () => {
    const before = emptyBoard();
    const playerLanding = enumerateResting(before, 'O').find((p) => p.col === 0)!;
    const bestLanding = enumerateResting(before, 'O').find((p) => p.col === 2)!;
    const g = makeGraded({
      piece: 'O',
      boardBefore: before,
      playerLanding,
      boardAfterPlayer: lockAndClear(before, 'O', playerLanding).board,
      playerCleared: 0,
      bestLanding,
      boardAfterBest: lockAndClear(before, 'O', bestLanding).board,
      bestCleared: 0,
    });
    categorize(g, null);
    expect(g.categories).toEqual(['better shape']);
  });
});

describe('headline', () => {
  it('picks the highest-priority category present, ahead of ones that fired too', () => {
    expect(headline(['built a dependency', 'avoidable hole', 'missed tuck or spin'])).toBe(
      'missed tuck or spin',
    );
    expect(headline(['built a dependency', 'unnecessary burn'])).toBe('unnecessary burn');
  });

  it('falls back to better shape when that is the only category', () => {
    expect(headline(['better shape'])).toBe('better shape');
  });
});

describe('pressEdges', () => {
  const sample = (t: number, left: boolean): ExecSample => ({
    t,
    left,
    right: false,
    down: false,
    a: false,
    b: false,
    hz: null,
    tap: null,
    dly: null,
  });

  it('bridges a two-frame dropout into a single held press (one edge)', () => {
    const samples = [true, false, false, true].map((v, i) => sample(i, v));
    expect(pressEdges(samples, 'left')).toEqual([0]);
  });

  it('does not bridge a three-frame dropout: it reads as two separate presses', () => {
    const samples = [true, false, false, false, true].map((v, i) => sample(i, v));
    expect(pressEdges(samples, 'left')).toEqual([0, 4]);
  });
});

describe('pieceExecutions', () => {
  it('computes a two-tap burst hz from the NTSC frame cadence', () => {
    const frameMs = 1000 / NTSC_HZ;
    const gap = 5;
    const sample = (t: number, left: boolean): ExecSample => ({
      t,
      left,
      right: false,
      down: false,
      a: false,
      b: false,
      hz: null,
      tap: null,
      dly: null,
    });
    // One sample per frame, held true only on frame 0 and frame `gap`.
    const samples: ExecSample[] = [];
    for (let frame = 0; frame <= gap; frame++) {
      samples.push(sample(frame * frameMs, frame === 0 || frame === gap));
    }
    const placements: CoachPlacement[] = [
      {
        index: 1,
        boardBefore: emptyBoard(),
        piece: 'O',
        nextPiece: null,
        level: 18,
        lines: 0,
        score: 0,
        boardAfter: emptyBoard(),
        scoreAfter: 0,
        spawnT: 0,
      },
    ];
    const [exec] = pieceExecutions(placements, samples, gap * frameMs + 100);
    expect(exec.bursts).toHaveLength(1);
    expect(exec.bursts[0].taps).toBe(2);
    expect(exec.bursts[0].hz).toBeCloseTo((NTSC_HZ * 1) / gap, 6);
    expect(exec.bursts[0].hz).toBeCloseTo(1000 / (gap * frameMs), 6);
  });
});

describe('trendWord', () => {
  it('reads steady inside the margin', () => {
    expect(trendWord(100, 110, true)).toBe('steady');
    expect(trendWord(100, 110, false)).toBe('steady');
  });

  it('reads improving or worse past the margin, honoring which direction is good', () => {
    expect(trendWord(100, 70, true)).toBe('improving');
    expect(trendWord(100, 70, false)).toBe('worse');
    expect(trendWord(100, 130, false)).toBe('improving');
    expect(trendWord(100, 130, true)).toBe('worse');
  });
});

describe('markScramble', () => {
  function stubGraded(index: number): GradedPlacement {
    const before = emptyBoard();
    return makeGraded({
      index,
      piece: 'O',
      boardBefore: before,
      playerLanding: { rotation: 0, row: 18, col: 0 },
      boardAfterPlayer: before,
      playerCleared: 0,
      bestLanding: { rotation: 0, row: 18, col: 0 },
      boardAfterBest: before,
      bestCleared: 0,
    });
  }

  it('marks a closed range (the players own recovery) and an open-ended one (never recovered), and ignores an escape the engine solved', () => {
    const graded = [1, 2, 3, 4, 5, 6].map(stubGraded);
    const escapes: EscapeIncident[] = [
      // The engine escaped this one: never counts toward scramble, whatever its own numbers say.
      {
        pieceIndex: 1,
        kind: 'burned 1',
        playerPieces: 1,
        enginePieces: 2,
        engineToppedOut: false,
      },
      // The engine topped out of this one: pieces 2-3 are scramble (2 + 2 - 1).
      {
        pieceIndex: 2,
        kind: 'burned 2',
        playerPieces: 2,
        enginePieces: null,
        engineToppedOut: true,
      },
      // The engine topped out of this one too, and the player never recovered: open-ended.
      {
        pieceIndex: 5,
        kind: 'covered holes',
        playerPieces: null,
        enginePieces: null,
        engineToppedOut: true,
      },
    ];
    markScramble(graded, escapes);
    const scrambled = graded.filter((g) => g.scrambled).map((g) => g.placement.index);
    expect(scrambled).toEqual([2, 3, 5, 6]);
  });

  it('still counts every miss when the engine was alive at the end of the replay, only not tetris ready', () => {
    const graded = [1, 2, 3].map(stubGraded);
    markScramble(graded, [
      {
        pieceIndex: 1,
        kind: 'covered holes',
        playerPieces: null,
        enginePieces: null,
        engineToppedOut: false,
      },
    ]);
    expect(graded.some((g) => g.scrambled)).toBe(false);
  });
});

describe('escapeBenchmark', () => {
  function buriedGame(pieces: number): GradedPlacement[] {
    const buried = emptyBoard();
    for (let c = 0; c < 9; c++) buried[ROWS - 2][c] = 1;
    buried[ROWS - 1][9] = 1;
    return Array.from({ length: pieces }, (_, k) =>
      makeGraded({
        index: k + 1,
        piece: 'O',
        boardBefore: buried,
        playerLanding: { rotation: 0, row: 16, col: 0 },
        boardAfterPlayer: buried,
        playerCleared: 0,
        bestLanding: { rotation: 0, row: 16, col: 0 },
        boardAfterBest: buried,
        bestCleared: 0,
      }),
    );
  }
  const opsThat = (answer: (call: number, q: CoachQuery) => Grid | null): CoachEngineOps => {
    let call = 0;
    return {
      async bestBoard(q) {
        return answer(++call, q);
      },
      async rateMove() {
        return { playerValue: 0, bestValue: 0 };
      },
      async valueBoard() {
        return null;
      },
    };
  };

  it('does not call a board lost because the recorded pieces ran out', async () => {
    const alive = opsThat((_, q) => q.board);
    const [incident] = await escapeBenchmark(alive, buriedGame(4), LENSES[0]);
    expect(incident).toMatchObject({ enginePieces: null, engineToppedOut: false });
  });

  it('calls a board lost when the engine itself has no legal move left', async () => {
    const dies = opsThat((call, q) => (call < 3 ? q.board : null));
    const [incident] = await escapeBenchmark(dies, buriedGame(4), LENSES[0]);
    expect(incident).toMatchObject({ enginePieces: null, engineToppedOut: true });
  });
});

describe('gradeGame fallback ladder', () => {
  function stubPlacement(): CoachPlacement {
    const board = emptyBoard();
    return {
      index: 1,
      boardBefore: board,
      piece: 'O',
      nextPiece: 'T',
      level: 18,
      lines: 0,
      score: 0,
      boardAfter: board,
      scoreAfter: 0,
      spawnT: 0,
    };
  }

  it('falls back to no lookahead when the real-lookahead rate-move throws but the no-lookahead one succeeds', async () => {
    const ops: CoachEngineOps = {
      async bestBoard() {
        return null;
      },
      async rateMove(q: CoachQuery) {
        if (q.nextPiece !== null) throw new Error('rate-move cannot match this maneuver');
        return { playerValue: 10, bestValue: 40 };
      },
      async valueBoard() {
        return null;
      },
    };
    const [g] = await gradeGame(ops, [stubPlacement()], LENSES[0]);
    expect(g.gradeNote).toBe(NO_LOOKAHEAD_NOTE);
    expect(g.loss).toBe(30);
    expect(g.lossCapped).toBe(false);
  });

  it('falls back to valuing resulting boards when both rate-move attempts throw', async () => {
    let valueCalls = 0;
    const ops: CoachEngineOps = {
      async bestBoard() {
        return emptyBoard(); // a resulting board for the engine's best move
      },
      async rateMove() {
        throw new Error('rate-move cannot match this maneuver either way');
      },
      async valueBoard() {
        valueCalls++;
        // First call values the engine's best board, second the player's.
        return valueCalls === 1 ? 100 : 20;
      },
    };
    const [g] = await gradeGame(ops, [stubPlacement()], LENSES[0]);
    expect(g.gradeNote).toBe(MANEUVER_VALUED_NOTE);
    expect(g.loss).toBe(80);
    expect(valueCalls).toBe(2);
  });

  it('leaves a placement honestly ungraded when every fallback fails', async () => {
    const ops: CoachEngineOps = {
      async bestBoard() {
        return null;
      },
      async rateMove() {
        throw new Error('engine unreachable');
      },
      async valueBoard() {
        return null;
      },
    };
    const [g] = await gradeGame(ops, [stubPlacement()], LENSES[0]);
    expect(g.loss).toBeNull();
    expect(g.gradeNote).toMatch(/^ungraded: /);
  });
});

describe('attribute', () => {
  const lens = LENSES[0];

  function gradedMove(playerCol: number, bestCol: number): GradedPlacement {
    const g = makeGraded({
      piece: 'O',
      boardBefore: emptyBoard(),
      playerLanding: { rotation: 0, row: 18, col: playerCol },
      boardAfterPlayer: emptyBoard(),
      playerCleared: 0,
      bestLanding: { rotation: 0, row: 18, col: bestCol },
      boardAfterBest: emptyBoard(),
      bestCleared: 0,
    });
    g.tier = 'notable';
    return g;
  }

  it('reads a same-column miss as a choice, since steering was never the difference', () => {
    const g = gradedMove(3, 3);
    attribute(g, makeExec(), lens);
    expect(g.attribution).toBe('choice');
    expect(g.attributionWhy).toBe("same column, so taps weren't the difference");
  });

  const slowHz = lens.hz - 3;
  const pressing = (direction: 'left' | 'right') => [{ t: 0, direction }];

  it('reads a slow burst that stopped short of the better spot as fingers', () => {
    const g = gradedMove(3, 6);
    attribute(g, makeExec({ displayHz: slowHz, presses: pressing('right') }), lens);
    expect(g.attribution).toBe('fingers');
    expect(g.attributionWhy).toBe(
      `the piece stopped short, and you tapped at ${slowHz.toFixed(1)}hz instead of ${lens.hz}hz`,
    );
  });

  it('never blames slow taps for a piece that went the other way or past the spot', () => {
    const g = gradedMove(3, 6);
    attribute(g, makeExec({ displayHz: slowHz, presses: pressing('left') }), lens);
    expect(g.attribution).toBe('unattributed');
  });

  it('reads a slow burst that finished with time to spare as a choice', () => {
    const g = gradedMove(3, 6);
    attribute(
      g,
      makeExec({ displayHz: slowHz, presses: pressing('right'), idleTailMs: 400 }),
      lens,
    );
    expect(g.attribution).toBe('choice');
  });

  it('does not mistake the wait for a line clear for time to spare', () => {
    const g = gradedMove(3, 6);
    g.playerCleared = 1;
    attribute(g, makeExec({ idleTailMs: 400 }), lens);
    expect(g.attribution).toBe('unattributed');
  });

  it('reads inputs that settled early as a choice', () => {
    const g = gradedMove(3, 6);
    // 400ms of idle after the last input clears attribute's settled-tail bar.
    attribute(g, makeExec({ idleTailMs: 400 }), lens);
    expect(g.attribution).toBe('choice');
    expect(g.attributionWhy).toBe('you were done moving with time to spare');
  });

  it('leaves a late-first-input miss unattributed, naming the delay as context only', () => {
    const g = gradedMove(3, 6);
    // A burst neither slow nor settled, only a late first input: not proof.
    attribute(g, makeExec({ dly: LATE_DLY }), lens);
    expect(g.attribution).toBe('unattributed');
    expect(g.attributionWhy).toBe(
      `you started moving ${LATE_DLY} frames after the piece spawned, but that doesn't prove it was a misdrop`,
    );
  });
});

describe('gameStats', () => {
  /** A board whose tallest column stands exactly `h` cells high (column 0). */
  function boardOfHeight(h: number): Grid {
    const g = emptyBoard();
    for (let r = ROWS - h; r < ROWS; r++) g[r][0] = 1;
    return g;
  }

  it('counts a drought only once 13 pieces pass with no longbar', () => {
    const twelve = Array.from({ length: 12 }, (_, k) => statGraded({ index: k, piece: 'O' }));
    expect(gameStats(twelve).droughts).toBe(0);
    expect(gameStats(twelve).longestDrought).toBe(12);
    const thirteen = Array.from({ length: 13 }, (_, k) => statGraded({ index: k, piece: 'O' }));
    expect(gameStats(thirteen).droughts).toBe(1);
    expect(gameStats(thirteen).longestDrought).toBe(13);
  });

  it('counts a close call once per rising edge into the danger zone, not per high piece', () => {
    const low = DANGER_HEIGHT - 1;
    const heights = [low, DANGER_HEIGHT, DANGER_HEIGHT, low, DANGER_HEIGHT];
    const graded = heights.map((h, k) => statGraded({ index: k, boardBefore: boardOfHeight(h) }));
    const stats = gameStats(graded);
    // Two upward crossings; the piece that stays high never re-counts.
    expect(stats.closeCalls).toBe(2);
    expect(stats.timeHighSharePct).toBeCloseTo(60, 6);
  });

  it('slices the transition window at TRANSITION_WINDOW pieces after reaching 19', () => {
    const pre = [
      statGraded({ index: 0, level: 18, loss: 20 }),
      statGraded({ index: 1, level: 18, loss: 40 }),
    ];
    const window = Array.from({ length: TRANSITION_WINDOW }, (_, k) =>
      statGraded({ index: 2 + k, level: 19, loss: 100 }),
    );
    const beyond = statGraded({ index: 2 + TRANSITION_WINDOW, level: 19, loss: 999, tier: 'way' });
    const stats = gameStats([...pre, ...window, beyond]);
    expect(stats.transitionWindow).not.toBeNull();
    expect(stats.transitionWindow!.preMeanLoss).toBe(30);
    expect(stats.transitionWindow!.windowMeanLoss).toBe(100);
    expect(stats.transitionWindow!.windowMistakes).toBe(0);
  });

  it('captions a death only when the final board stacked at least 16 high', () => {
    const tall = boardOfHeight(16);
    const withTall = gameStats([statGraded({ level: 18, boardAfterPlayer: tall })]);
    expect(withTall.deathContext).not.toBeNull();
    expect(withTall.deathContext!.board).toBe(tall);
    expect(withTall.deathContext!.segment).toBe('pre-transition');
    expect(withTall.deathContext!.holes).toBe(0);
    // One row shorter reads as a recording that stopped mid-stack, not a topout.
    const withShort = gameStats([statGraded({ level: 18, boardAfterPlayer: boardOfHeight(15) })]);
    expect(withShort.deathContext).toBeNull();
  });

  it('reports a mistake count per segment alongside the whole-game total', () => {
    const graded = [
      statGraded({ index: 0, level: 18, tier: 'notable' }),
      statGraded({ index: 1, level: 18, tier: null }),
      statGraded({ index: 2, level: 19, tier: 'way' }), // 19-28 mistake
      statGraded({ index: 3, level: 25, tier: 'way' }), // 19-28 mistake
      statGraded({ index: 4, level: 29, tier: null }),
    ];
    const { mistakeCounts } = gameStats(graded);
    expect(mistakeCounts.whole).toBe(3);
    expect(mistakeCounts.bySegment['pre-transition']).toBe(1);
    expect(mistakeCounts.bySegment['19-28']).toBe(2);
    expect(mistakeCounts.bySegment['29+']).toBe(0);
  });

  it('reads null/zero throughout for an empty graded list, not -Infinity or NaN', () => {
    const stats = gameStats([]);
    expect(stats.levelReached).toBe(0);
    expect(stats.timeHighSharePct).toBe(0);
    expect(stats.tetrisRatePct.whole).toBeNull();
    expect(stats.deathContext).toBeNull();
  });
});

describe('speedReadinessData', () => {
  it('flags weak taps when too few 19-speed bursts meet the tap bar', () => {
    const graded = [
      statGraded({ index: 0, level: 19 }),
      statGraded({ index: 1, level: 19 }),
      statGraded({ index: 2, level: 19 }),
    ];
    const execs = [
      makeExec({ index: 0, displayHz: READY_19_HZ, maxTap: 6 }),
      makeExec({ index: 1, displayHz: READY_19_HZ - 1, maxTap: 6 }),
      makeExec({ index: 2, displayHz: READY_19_HZ - 1, maxTap: 3 }), // just under, not held
    ];
    // One burst in three meets the bar, a 33% share under the READY_SHARE floor.
    expect(1 / 3).toBeLessThan(READY_SHARE);
    const data = speedReadinessData(graded, execs);
    expect(data.gap).toBe('weak-taps');
    expect(data.at19).toBe(3);
    expect(data.bursts19Count).toBe(3);
    expect(data.meeting19SharePct).toBe(33);
    expect(data.bursts19Median).toBe(READY_19_HZ - 1);
    // Only the two bursts held for 5+ taps count; the fastest of them is bestHeld.
    expect(data.bestHeld).toBe(READY_19_HZ);
  });

  it('flags a quality drift when late-game loss climbs past the yardstick', () => {
    const early = [
      statGraded({ index: 0, level: 19, lines: YARDSTICK_LINES - 30, loss: 20 }),
      statGraded({ index: 1, level: 19, lines: YARDSTICK_LINES - 30, loss: 20 }),
    ];
    const late = [
      statGraded({ index: 2, level: 19, lines: YARDSTICK_LINES, loss: 60 }),
      statGraded({ index: 3, level: 19, lines: YARDSTICK_LINES, loss: 60 }),
    ];
    const graded = [...early, ...late];
    const execs = graded.map((_, k) => makeExec({ index: k }));
    expect(60 - 20).toBeGreaterThan(READY_QUALITY_DRIFT);
    const data = speedReadinessData(graded, execs);
    expect(data.gap).toBe('quality-drift');
    expect(data.earlyCount).toBe(2);
    expect(data.earlyMean).toBe(20);
    expect(data.lateCount).toBe(2);
    expect(data.lateMean).toBe(60);
  });
});
