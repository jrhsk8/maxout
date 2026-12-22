/**
 * Focused coverage for insertAbandonResult: the single insert-then-rate sequence shared by a live
 * leave, the pending-marker silent-drop repair, and the resumable bot match's explicit abandon.
 */

import { describe, expect, it } from 'vitest';

import type { DataAccess, DuelRating, Glicko, NewDuelResult } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { type AbandonFacts, insertAbandonResult } from './duel-session.js';

const me: Glicko = { rating: 1500, deviation: 90, volatility: 0.06 };
const opponent: Glicko = { rating: 1500, deviation: 90, volatility: 0.06 };

const resultFields: NewDuelResult = {
  matchId: 'm1',
  userId: 'u1',
  inputs: '',
  score: 100,
  lines: 2,
  level: 18,
  endReason: 'abandoned',
  source: 'clone',
};

function fakeDb(opts: { failInsert?: boolean } = {}) {
  const calls: string[] = [];
  let ratingWritten: DuelRating | null = null;

  const db: Pick<DataAccess, 'insertDuelResult' | 'applyDuelRating'> = createFakeDataAccess({
    async insertDuelResult() {
      if (opts.failInsert) throw new Error('insert boom');
      calls.push('insertDuelResult');
    },
    async applyDuelRating(_matchId: string, userId: string, rating) {
      calls.push('applyDuelRating');
      ratingWritten = { userId, games: 1, ...rating };
      return true;
    },
  });

  return { db, calls, getRatingWritten: () => ratingWritten };
}

/** Rated, started, ratings-in-hand facts (the eligible case); override per test. */
function facts(overrides: Partial<AbandonFacts> = {}): AbandonFacts {
  return {
    matchId: 'm1',
    userId: 'u1',
    rated: true,
    started: true,
    ratings: { me, opponent },
    resultFields,
    ...overrides,
  };
}

describe('insertAbandonResult (the shared abandon-and-rate eligibility)', () => {
  it('a rated, started drop with ratings in hand inserts the row and rates a loss', async () => {
    const { db, calls } = fakeDb();

    const rated = await insertAbandonResult(db, facts());

    expect(rated).toBe(true);
    expect(calls).toEqual(['insertDuelResult', 'applyDuelRating']);
  });

  it('an unrated match never rates, even started with ratings in hand', async () => {
    const { db, calls } = fakeDb();

    const rated = await insertAbandonResult(db, facts({ rated: false }));

    expect(rated).toBe(false);
    expect(calls).toEqual(['insertDuelResult']);
  });

  it('a drop before play began never rates, even on a rated match', async () => {
    const { db, calls } = fakeDb();

    const rated = await insertAbandonResult(db, facts({ started: false }));

    expect(rated).toBe(false);
    expect(calls).toEqual(['insertDuelResult']);
  });

  it('missing ratings never rates, even rated and started', async () => {
    const { db, calls } = fakeDb();

    const rated = await insertAbandonResult(db, facts({ ratings: undefined }));

    expect(rated).toBe(false);
    expect(calls).toEqual(['insertDuelResult']);
  });

  it('an insert failure propagates to the caller and never rates', async () => {
    const { db, calls } = fakeDb({ failInsert: true });

    await expect(insertAbandonResult(db, facts())).rejects.toThrow('insert boom');
    expect(calls).toEqual([]);
  });
});
