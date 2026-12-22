/** The full end-to-end pipeline test. */
import { describe, expect, it } from 'vitest';

import { decodeBoard } from '@trainer/core';

import { DEFAULT_BASE_URL, StackRabbitClient } from '../engine/client.js';
import { SelfPlayBoardSource } from '../selfplay/self-play.js';
import { type ComboContext, isReachablePlacement, sweepCombos } from './combo.js';
import { DEFAULT_GENERATION_CONFIG, generateBank } from './generate.js';
import { recordingInsertDb } from './test-support.js';

const baseUrl = process.env.STACKRABBIT_URL ?? DEFAULT_BASE_URL;
const engineUp = await new StackRabbitClient({ baseUrl }).ping();

const recordingDb = recordingInsertDb;

describe.skipIf(!engineUp)('Generation pipeline (deep, live engine)', () => {
  it('stores reachable best-combo puzzles, re-verified independently by outcome', async () => {
    const engine = new StackRabbitClient({ baseUrl });
    const source = new SelfPlayBoardSource(engine, Math.random, {
      minDepth: 6,
      maxDepth: 14,
      noiseRate: 0.2,
    });
    const db = recordingDb();

    const result = await generateBank(
      { source, engine, db },
      { targetCount: 2, maxCandidates: 80 },
    );
    expect(result.stored.length).toBeGreaterThan(0);

    for (const puzzle of db.stored) {
      const board = decodeBoard(puzzle.board);
      const ctx: ComboContext = {
        board,
        piece1: puzzle.piece1,
        piece2: puzzle.piece2,
        level: 18,
        lines: 0,
      };

      const combos = await sweepCombos(engine, ctx, DEFAULT_GENERATION_CONFIG.valuationTimeline);
      expect(combos.length).toBeGreaterThan(0);

      // The stored rank-1 is a genuine engine-swept combo, re-verified by its resulting-board
      // outcome, not a fabricated one.
      const top = puzzle.combos!.entries[0];
      const topCombo = combos.find((c) => c.boardKey === top.boardKey);
      expect(topCombo).toBeDefined();

      // Consistency: the stored optimal line is that rank-1 combo's (rotation, col).
      expect(puzzle.optimalLine[0]).toEqual({ rotation: top.rot1, col: top.col1 });
      expect(puzzle.optimalLine[1]).toEqual({ rotation: top.rot2, col: top.col2 });

      expect(isReachablePlacement(board, puzzle.piece1, topCombo!.p1)).toBe(true);

      // The stored table is well-formed: rank-1 scores 100, total at least the stored count.
      expect(top.score).toBe(100);
      expect(puzzle.combos!.total).toBeGreaterThanOrEqual(puzzle.combos!.entries.length);
      expect(typeof puzzle.acceptCount).toBe('number');
      expect(typeof puzzle.glicko!.rating).toBe('number');
    }
  }, 180_000);
});
