/**
 * Checks how a puzzle attempt gets saved: in what order, what drills and unrated puzzles skip, and
 * what the player sees if saving fails.
 */

import { describe, expect, it } from 'vitest';

import { comboOutcomeKey, type ComboTable, emptyBoard, type Placement } from '@trainer/core';
import type { Attempt, NewAttempt, PuzzleSkillSettlementInput } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { recordAttempt, type RecordAttemptDb } from './record-attempt.js';

const board0 = emptyBoard();
const piece1 = 'T' as const;
const piece2 = 'L' as const;
const line: readonly Placement[] = [
  { rotation: 0, col: 0 },
  { rotation: 0, col: 3 },
];
const solvedKey = comboOutcomeKey(board0, piece1, piece2, [line[0], line[1]]);

/** A ComboTable whose single entry matches `line`'s resulting board: a 100-score solve. */
const solvingCombos: ComboTable = {
  entries: [{ rot1: 0, col1: 0, rot2: 0, col2: 3, score: 100, boardKey: solvedKey }],
  total: 1,
};

const missingCombos: ComboTable = { entries: [], total: 0 };

function basePuzzle(combos: ComboTable) {
  return { id: 'p1', piece1, piece2, combos };
}

/** Keeps the order things get saved in. `failSaves` is how many saves fail before one works. */
function fakeDb({ failSaves = 0, failLog = false } = {}) {
  const calls: string[] = [];
  const saved: PuzzleSkillSettlementInput[] = [];
  const logged: NewAttempt[] = [];
  const db: RecordAttemptDb = createFakeDataAccess({
    async settlePuzzleSkillAttempt(attempt) {
      calls.push('save');
      saved.push(attempt);
      if (saved.length <= failSaves) throw new Error('save failed');
      return {
        attemptId: attempt.attemptId,
        createdAt: '2026-08-07T00:00:00.000Z',
        ratingBefore: 5000,
        ratingAfter: 5000.375,
      };
    },
    async insertAttempt(attempt): Promise<Attempt> {
      if (failLog) throw new Error('log failed');
      calls.push('log');
      logged.push(attempt);
      return {
        id: 'a1',
        userId: attempt.userId,
        puzzleId: attempt.puzzleId,
        userLine: attempt.userLine,
        solved: attempt.solved,
        score: attempt.score ?? null,
        ratingAfter: attempt.ratingAfter ?? null,
        rated: attempt.rated ?? true,
        createdAt: '2026-08-07T00:00:00.000Z',
      };
    },
    async getPuzzleSolveStats() {
      calls.push('stats');
      return { total: 1, solved: 1 };
    },
  });
  return { db, calls, saved, logged };
}

async function runAttempt(...args: Parameters<typeof recordAttempt>) {
  const result = recordAttempt(...args);
  return { ...result, ...(await result.settled) };
}

describe('recordAttempt', () => {
  it('gives the grade right away and saves after', async () => {
    const { db, calls } = fakeDb();
    const result = recordAttempt(db, 'u1', basePuzzle(solvingCombos), board0, line);
    expect(result.solved).toBe(true);
    expect(result.score).toBe(100);
    await result.settled;
    expect(calls).toEqual(['save', 'stats']);
  });

  it('reports the rating change that was saved', async () => {
    const { db, saved, logged } = fakeDb();
    const result = await runAttempt(db, 'u1', basePuzzle(solvingCombos), board0, line);
    expect(saved[0]).toMatchObject({ userId: 'u1', puzzleId: 'p1', solved: true, score: 100 });
    expect(logged).toHaveLength(0);
    expect(result.rating).toEqual({
      before: { rating: 5000 },
      after: { rating: 5000.375 },
      delta: 0.375,
    });
    expect(result.ratingUnavailable).toBe(false);
  });

  it('saves a miss as a miss', async () => {
    const { db, saved } = fakeDb();
    const result = await runAttempt(db, 'u1', basePuzzle(missingCombos), board0, line);
    expect(result.solved).toBe(false);
    expect(saved[0]).toMatchObject({ solved: false, score: null });
  });

  it('tries a failed save once more with the same id, so it can only count once', async () => {
    const { db, saved } = fakeDb({ failSaves: 1 });
    const result = await runAttempt(db, 'u1', basePuzzle(solvingCombos), board0, line);
    expect(saved).toHaveLength(2);
    expect(saved[1].attemptId).toBe(saved[0].attemptId);
    expect(result.rating?.delta).toBe(0.375);
  });

  it('says the rating is unavailable when it cannot save, and never makes one up', async () => {
    const { db } = fakeDb({ failSaves: 2 });
    const result = await runAttempt(db, 'u1', basePuzzle(solvingCombos), board0, line);
    expect(result.solved).toBe(true);
    expect(result.rating).toBeNull();
    expect(result.ratingUnavailable).toBe(true);
  });

  it('saves nothing for a drill', async () => {
    const { db, calls } = fakeDb();
    const result = await runAttempt(db, 'u1', basePuzzle(solvingCombos), board0, line, 'drill');
    expect(calls).toEqual(['stats']);
    expect(result.solved).toBe(true);
    expect(result.rating).toBeNull();
    expect(result.ratingUnavailable).toBe(false);
  });

  it('logs an unrated attempt without touching the rating', async () => {
    const { db, calls, logged } = fakeDb();
    const result = await runAttempt(db, 'u1', basePuzzle(solvingCombos), board0, line, 'unrated');
    expect(calls).toEqual(['log', 'stats']);
    expect(logged[0].rated).toBe(false);
    expect(result.rating).toBeNull();
    expect(result.ratingUnavailable).toBe(false);
  });

  it('still gives the grade when an unrated attempt fails to log', async () => {
    const { db } = fakeDb({ failLog: true });
    const result = await runAttempt(db, 'u1', basePuzzle(solvingCombos), board0, line, 'unrated');
    expect(result.solved).toBe(true);
    expect(result.ratingUnavailable).toBe(false);
  });
});
