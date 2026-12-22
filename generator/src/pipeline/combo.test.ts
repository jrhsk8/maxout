/** Checks the combo sweep and grading table build. */

import { describe, expect, it } from 'vitest';

import {
  applyPlacement,
  applyRestingPlacement,
  boardKey,
  emptyBoard,
  type Grid,
} from '@trainer/core';
import { CORRECT_SCORE_THRESHOLD } from '@trainer/core';

import {
  type EngineMove,
  type MoveQuery,
  type RateMoveResult,
  StackRabbitTransientError,
} from '../engine/index.js';
import {
  boardHealth,
  comboCleanliness,
  type ComboContext,
  type ComboEngine,
  CORRECT_GAP_MARGIN,
  isEngineRefusal,
  isReachablePlacement,
  normalizeCombos,
  normalizedScores,
  rank1QualityReason,
  rankCombosBySanity,
  type ScoredCombo,
  sweepCombos,
} from './combo.js';

describe('isEngineRefusal', () => {
  it('does not turn a contradictory selected-move refusal into a placement verdict', () => {
    expect(
      isEngineRefusal(
        new StackRabbitTransientError(
          'selected-move rating',
          'rate-move failed: Error: player move not found',
        ),
      ),
    ).toBe(false);
  });
});

const combo = (col1: number, col2: number, value: number, key: string): ScoredCombo => ({
  p1: { rotation: 0, row: 18, col: col1 },
  p2: { rotation: 0, row: 18, col: col2 },
  value,
  board2: emptyBoard(),
  boardKey: key,
});

describe('normalizedScores / normalizeCombos — gap-from-best', () => {
  it('anchors to gap from the best (rank-1 = 100), not the worst legal, as floats', () => {
    // Best = 10; gaps 0 / 5 / 10 → 100 / 100−0.625·5 / 100−0.625·10 (no rounding).
    const combos = [combo(0, 0, 10, 'a'), combo(1, 0, 5, 'b'), combo(2, 0, 0, 'c')];
    expect(normalizedScores(combos)).toEqual([100, 96.875, 93.75]);
    const table = normalizeCombos(combos, 30);
    expect(table.total).toBe(3);
    expect(table.entries.map((e) => e.score)).toEqual([100, 96.875, 93.75]);
    expect(table.entries[0]).toMatchObject({ rot1: 0, col1: 0, boardKey: 'a' });
  });

  it('grades the gap=MARGIN boundary correct and just past it incorrect', () => {
    // The win line is now 97 ⇔ gap ≤ CORRECT_GAP_MARGIN (4.8) at the pinned k=0.625.
    const atMargin = normalizedScores([
      combo(0, 0, 100, 'a'),
      combo(1, 0, 100 - CORRECT_GAP_MARGIN, 'b'),
    ]);
    expect(atMargin[1]).toBe(CORRECT_SCORE_THRESHOLD); // exactly 97, still correct
    const pastMargin = normalizedScores([
      combo(0, 0, 100, 'a'),
      combo(1, 0, 100 - CORRECT_GAP_MARGIN - 0.1, 'b'),
    ]);
    expect(pastMargin[1]).toBeLessThan(CORRECT_SCORE_THRESHOLD);
  });

  it('grades a move the OLD min-max scheme passed (≥95) as incorrect', () => {
    // Values 1000 / 980 / 0: old min-max gave the middle (980−0)/1000·100 = 98 (correct).
    const scores = normalizedScores([
      combo(0, 0, 1000, 'a'),
      combo(1, 0, 980, 'b'),
      combo(2, 0, 0, 'c'),
    ]);
    expect(scores[1]).toBe(87.5);
    expect(scores[1]).toBeLessThan(CORRECT_SCORE_THRESHOLD);
  });

  it('gives the same score for the same absolute gap across puzzles with different worst-legal tails', () => {
    // Both have a rank-2 gap of 8, but wildly different worst-legal anchors.
    const tight = normalizedScores([combo(0, 0, 50, 'a'), combo(1, 0, 42, 'b')]);
    const wide = normalizedScores([
      combo(0, 0, 1000, 'a'),
      combo(1, 0, 992, 'b'),
      combo(2, 0, -500, 'c'),
    ]);
    expect(tight[1]).toBe(95);
    expect(wide[1]).toBe(95);
  });

  it('keeps only the top-K but reports the full ranked total, each with a boardKey', () => {
    const combos = Array.from({ length: 40 }, (_, i) => combo(i % 10, 0, 100 - i, `k${i}`));
    const table = normalizeCombos(combos, 30);
    expect(table.entries).toHaveLength(30);
    expect(table.total).toBe(40);
    expect(table.entries[0].score).toBe(100);
    expect(table.entries.every((e) => typeof e.boardKey === 'string')).toBe(true);
  });

  it('keeps rank-1 at 100 when the sanity re-rank seats a lower-value combo first', () => {
    const ordered = [combo(0, 0, 98, 'clean-rank1'), combo(1, 0, 100, 'demoted-higher-value')];
    const scores = normalizedScores(ordered);
    expect(scores[0]).toBe(100);
    const table = normalizeCombos(ordered, 30);
    expect(table.entries[0].score).toBe(100);
    expect(table.entries[1].score).toBe(100); // higher value clamps to 100, non-increasing
  });

  it('scores every combo 100 when they all tie', () => {
    const table = normalizeCombos([combo(0, 0, 7, 'a'), combo(1, 0, 7, 'b')], 30);
    expect(table.entries.every((e) => e.score === 100)).toBe(true);
    expect(table.total).toBe(2);
  });

  it('is empty for no combos', () => {
    expect(normalizeCombos([], 30)).toEqual({ entries: [], total: 0 });
    expect(normalizedScores([])).toEqual([]);
  });
});

/** A fake engine whose per-piece best-move value comes from `values`. */
function healthEngine(values: Partial<Record<string, number | null>>): ComboEngine {
  return {
    async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
      const v = values[query.currentPiece];
      if (v === null || v === undefined) return null;
      return {
        rotation: 0,
        x: 0,
        y: 0,
        board: applyPlacement(query.board, query.currentPiece, { rotation: 0, col: 0 }),
        totalValue: v,
      };
    },
    async rateMove(): Promise<RateMoveResult> {
      return { playerValue: 0, bestValue: 0 };
    },
  };
}

describe('boardHealth', () => {
  it('returns the minimum best-move value across the 7 piece types', async () => {
    const engine = healthEngine({ I: 30, O: 20, T: 25, S: 10, Z: 15, J: 22, L: 18 });
    expect(await boardHealth(engine, emptyBoard(), 18, 0, 'X.....')).toBe(10);
  });

  it('is -Infinity when any piece has no legal move (the fairness floor)', async () => {
    const engine = healthEngine({ I: 30, O: 20, T: 25, S: null, Z: 15, J: 22, L: 18 });
    expect(await boardHealth(engine, emptyBoard(), 18, 0, 'X.....')).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe('sweepCombos', () => {
  it('values every legal combo, keys by outcome, and returns them best-first', async () => {
    const engine: ComboEngine = {
      async getBestMove() {
        return null;
      },
      async rateMove(_query: MoveQuery, after: Grid): Promise<RateMoveResult> {
        const filled = after.flat().filter(Boolean).length;
        return { playerValue: filled, bestValue: 0 };
      },
    };
    const ctx: ComboContext = {
      board: emptyBoard(),
      piece1: 'O',
      piece2: 'O',
      level: 18,
      lines: 0,
    };
    const combos = await sweepCombos(engine, ctx, 'X.....');
    expect(combos.length).toBeGreaterThan(0);
    expect(combos.length).toBeLessThanOrEqual(81);
    const keys = new Set(combos.map((c) => c.boardKey));
    expect(keys.size).toBe(combos.length);
    for (let i = 1; i < combos.length; i++) {
      expect(combos[i - 1].value).toBeGreaterThanOrEqual(combos[i].value);
    }
    // Every combo's boardKey matches its stored board2.
    for (const c of combos) expect(c.boardKey).toBe(boardKey(c.board2));
  });

  it('values a TUCK combo and can rank it #1 (engine prefers low resulting stacks)', async () => {
    // A ledge across cols 4..7 at row 10; the space beneath is reachable only by a tuck.
    const board = emptyBoard();
    for (let c = 4; c <= 7; c++) board[10][c] = 1;

    const engine: ComboEngine = {
      async getBestMove() {
        return null;
      },
      async rateMove(_q: MoveQuery, after: Grid): Promise<RateMoveResult> {
        let v = 0;
        for (let r = 11; r < after.length; r++) if (after[r][4]) v++;
        return { playerValue: v, bestValue: 0 };
      },
    };
    const ctx: ComboContext = { board, piece1: 'I', piece2: 'O', level: 18, lines: 0 };
    const combos = await sweepCombos(engine, ctx, 'X.....');
    expect(combos.length).toBeGreaterThan(0);

    const best = combos[0];
    expect(best.p1).toMatchObject({ rotation: 1, col: 4, row: 16 });
    expect(isReachablePlacement(board, 'I', best.p1)).toBe(true);
  });

  it('re-values an engine-refused placement at roll-speed instead of dropping it', async () => {
    const refusedAtDas = (after: Grid): boolean => after[19][0] === 1 && after[19][1] === 1;
    const engine: ComboEngine = {
      async getBestMove() {
        return null;
      },
      async rateMove(query: MoveQuery, after: Grid): Promise<RateMoveResult> {
        if (refusedAtDas(after) && query.inputFrameTimeline !== 'X.') {
          throw new Error('player move not found');
        }
        const filled = after.flat().filter(Boolean).length;
        // Roll-speed valuations are distinguishable so the test can see one won.
        const bonus = query.inputFrameTimeline === 'X.' ? 1000 : 0;
        return { playerValue: filled + bonus, bestValue: 0 };
      },
    };
    const ctx: ComboContext = {
      board: emptyBoard(),
      piece1: 'O',
      piece2: 'O',
      level: 18,
      lines: 0,
    };

    const stats = { rollSpeedFallbacks: 0 };
    const combos = await sweepCombos(engine, ctx, 'X.....', stats);
    const rescued = combos.filter((c) => refusedAtDas(c.board2));
    expect(rescued.length).toBeGreaterThan(0);
    for (const c of rescued) expect(c.value).toBeGreaterThanOrEqual(1000);
    // Counts engine calls. Some of them end at the same board.
    expect(stats.rollSpeedFallbacks).toBeGreaterThanOrEqual(rescued.length);
  });

  it('propagates a transport error instead of reading it as a refusal', async () => {
    const engine: ComboEngine = {
      async getBestMove() {
        return null;
      },
      async rateMove(): Promise<RateMoveResult> {
        throw new Error('engine rate-move-cpp timed out after 60000ms');
      },
    };
    const ctx: ComboContext = {
      board: emptyBoard(),
      piece1: 'O',
      piece2: 'O',
      level: 18,
      lines: 0,
    };
    await expect(sweepCombos(engine, ctx, 'X.....')).rejects.toThrow('timed out');
  });

  it('keeps a placement the engine refuses at roll-speed too, anchored below the crown', async () => {
    // They now enter the table with an anchored value: present, ranked, and never above rank-1.
    const engine: ComboEngine = {
      async getBestMove() {
        return null;
      },
      async rateMove(_query: MoveQuery, after: Grid): Promise<RateMoveResult> {
        if (after[19][0] === 1 && after[19][1] === 1) throw new Error('player move not found');
        return { playerValue: after.flat().filter(Boolean).length, bestValue: 0 };
      },
    };
    const ctx: ComboContext = {
      board: emptyBoard(),
      piece1: 'O',
      piece2: 'O',
      level: 18,
      lines: 0,
    };
    const stats = { rollSpeedFallbacks: 0 };
    const combos = await sweepCombos(engine, ctx, 'X.....', stats);
    expect(combos.length).toBeGreaterThan(0);
    const anchored = combos.filter((c) => c.board2[19][0] === 1 && c.board2[19][1] === 1);
    expect(anchored.length).toBeGreaterThan(0);
    for (const c of anchored) {
      expect(Number.isFinite(c.value)).toBe(true);
      expect(c.value).toBeLessThanOrEqual(combos[0].value);
    }
    expect(stats.rollSpeedFallbacks).toBe(0);
  });
});

/**
 * A board whose column 0 has the given `maxHeight` and exactly `holeCount` covered holes beneath
 * it.
 */
function cleanlinessBoard(maxHeight: number, holeCount: number): Grid {
  const board = emptyBoard();
  for (let r = 20 - maxHeight; r < 20; r++) board[r][0] = 1; // solid column, 0 holes
  let carved = 0;
  for (let r = 19; r > 20 - maxHeight && carved < holeCount; r--, carved++) board[r][0] = 0;
  return board;
}

const sanityCombo = (
  value: number,
  maxHeight: number,
  holeCount: number,
  key: string,
): ScoredCombo => ({
  p1: { rotation: 0, row: 18, col: 0 },
  p2: { rotation: 0, row: 18, col: 1 },
  value,
  board2: cleanlinessBoard(maxHeight, holeCount),
  boardKey: key,
});

describe('combo cleanliness', () => {
  it('reports holes and tallest column of a combo board', () => {
    expect(comboCleanliness(sanityCombo(0, 6, 2, 'a'))).toEqual({ holes: 2, maxHeight: 6 });
  });
});

describe('rankCombosBySanity', () => {
  it('never ranks a strictly more holey AND no-shorter board above a cleaner one', () => {
    // A: the engine's value-best, but tall and holey.
    const a = sanityCombo(100, 13, 5, 'a');
    const b = sanityCombo(50, 13, 0, 'b');
    const ranked = rankCombosBySanity([a, b]);
    expect(ranked[0]).toBe(b);
    expect(ranked[1]).toBe(a);
  });

  it('preserves engine value order when no board is strictly holier-and-taller', () => {
    const hi = sanityCombo(100, 6, 0, 'hi');
    const lo = sanityCombo(40, 4, 0, 'lo');
    expect(rankCombosBySanity([lo, hi])).toEqual([hi, lo]);
    const a = sanityCombo(100, 6, 0, 'a');
    const b = sanityCombo(40, 4, 2, 'b');
    expect(rankCombosBySanity([b, a])).toEqual([a, b]);
  });
});

describe('rank1QualityReason', () => {
  it('rejects a rank-1 board that buries holes a no-taller alternative avoids', () => {
    const best = sanityCombo(100, 8, 5, 'best');
    const cleaner = sanityCombo(50, 8, 0, 'clean');
    expect(rank1QualityReason(best, [best, cleaner])).toBe('rank1-holey');
  });

  it('rejects a needless tower when a materially shorter alternative exists', () => {
    const tower = sanityCombo(100, 12, 0, 'tower');
    const shorter = sanityCombo(50, 4, 2, 'short');
    expect(rank1QualityReason(tower, [tower, shorter])).toBe('rank1-tower');
  });

  it('does NOT reject a mild height difference (engine shape judgement trusted)', () => {
    // Rank-1 leaves a height-4 board; a height-2 alternative exists.
    const best = sanityCombo(100, 4, 0, 'best');
    const flatter = sanityCombo(50, 2, 0, 'flat');
    expect(rank1QualityReason(best, [best, flatter])).toBeNull();
  });

  it('passes a clean, non-holey, non-tower rank-1', () => {
    const best = sanityCombo(100, 5, 0, 'best');
    const worse = sanityCombo(40, 8, 1, 'worse');
    expect(rank1QualityReason(best, [best, worse])).toBeNull();
  });
});

describe('isReachablePlacement', () => {
  it('accepts a reachable resting placement and rejects a floating one', () => {
    const board = emptyBoard();
    expect(isReachablePlacement(board, 'O', { rotation: 0, row: 18, col: 0 })).toBe(true);
    expect(isReachablePlacement(board, 'O', { rotation: 0, row: 0, col: 0 })).toBe(false);
  });

  it('confirms a tuck resting placement under an overhang is reachable', () => {
    const board = emptyBoard();
    for (let c = 4; c <= 7; c++) board[10][c] = 1;
    expect(isReachablePlacement(board, 'I', { rotation: 1, row: 16, col: 4 })).toBe(true);
    const after = applyRestingPlacement(board, 'I', { rotation: 1, row: 16, col: 4 });
    expect(after[19][4]).toBe(1);
  });
});
