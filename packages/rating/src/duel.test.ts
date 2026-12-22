/**
 * Checks the duel rating glue: win/loss/draw by final score and the per-game Glicko update with the
 * placement boost.
 */

import { describe, expect, it } from 'vitest';

import type { DataAccess, DuelRating, Glicko } from '@trainer/data';

import {
  duelOutcome,
  myCurrentDuelRating,
  recordDuelRating,
  seedDuelRating,
  updateDuelRating,
} from './duel.js';
import { MAX_BOOSTED_DELTA, SETTLED_DEVIATION } from './glicko.js';

describe('duelOutcome', () => {
  it('scores higher-final-score as a win, lower as a loss, tie as a draw', () => {
    expect(duelOutcome(500_000, 350_000)).toBe(1);
    expect(duelOutcome(350_000, 500_000)).toBe(0);
    expect(duelOutcome(420_000, 420_000)).toBe(0.5);
  });
});

describe('updateDuelRating', () => {
  const settled = (rating: number) => ({
    rating,
    deviation: SETTLED_DEVIATION,
    volatility: 0.06,
  });

  it('moves winner up and loser down, deterministically from the same snapshot', () => {
    const a = seedDuelRating();
    const b = seedDuelRating();
    const aWin = updateDuelRating(a, b, 1);
    const bLoss = updateDuelRating(b, a, 0);
    expect(aWin.delta).toBeGreaterThan(0);
    expect(bLoss.delta).toBeLessThan(0);
    expect(aWin.delta).toBeCloseTo(-bLoss.delta, 6);
    expect(updateDuelRating(a, b, 1)).toEqual(aWin);
  });

  it('a draw between equal ratings changes nothing', () => {
    const update = updateDuelRating(settled(1500), settled(1500), 0.5);
    expect(update.delta).toBeCloseTo(0, 6);
  });

  it('a draw moves an underdog up and a favourite down', () => {
    const underdog = updateDuelRating(settled(1300), settled(1700), 0.5);
    const favourite = updateDuelRating(settled(1700), settled(1300), 0.5);
    expect(underdog.delta).toBeGreaterThan(0);
    expect(favourite.delta).toBeLessThan(0);
  });

  it('boosts a fresh (high-RD) player harder than a settled one, capped', () => {
    const fresh = updateDuelRating(seedDuelRating(), settled(1500), 1);
    const veteran = updateDuelRating(settled(1500), settled(1500), 1);
    expect(fresh.delta).toBeGreaterThan(veteran.delta);
    expect(Math.abs(fresh.delta)).toBeLessThanOrEqual(MAX_BOOSTED_DELTA);
  });

  it('shrinks deviation with each game (the boost decays on its own)', () => {
    const before = seedDuelRating();
    const { after } = updateDuelRating(before, settled(1500), 1);
    expect(after.deviation).toBeLessThan(before.deviation);
  });

  it('flags placement-phase and capped moves so the UI can label them', () => {
    // A new player's first change is so big it hits the limit, which looks like it reset to 1500.
    const fresh = updateDuelRating(seedDuelRating(), settled(1500), 1);
    expect(fresh.placement).toBe(true);
    expect(fresh.capped).toBe(true);
    expect(fresh.delta).toBe(MAX_BOOSTED_DELTA);

    const veteran = updateDuelRating(settled(1500), settled(1500), 1);
    expect(veteran.placement).toBe(false);
    expect(veteran.capped).toBe(false);
    expect(Math.abs(veteran.delta)).toBeLessThan(MAX_BOOSTED_DELTA);
  });
});

function fakeDb(opts: { existing?: DuelRating | null; failApply?: boolean } = {}) {
  const stored = opts.existing ?? null;
  let applies = 0;
  let stampedRating: number | null = null;

  const db: Pick<DataAccess, 'getDuelRating' | 'applyDuelRating'> = {
    async getDuelRating() {
      return stored;
    },
    async applyDuelRating(_matchId: string, _userId: string, rating: Glicko) {
      if (opts.failApply) throw new Error('applyDuelRating boom');
      applies++;
      // The RPC's ledger: an already-stamped row writes nothing and reports false.
      if (stampedRating !== null) return false;
      stampedRating = rating.rating;
      return true;
    },
  };

  return { db, getApplies: () => applies, getStampedRating: () => stampedRating };
}

describe('recordDuelRating (compute and save together)', () => {
  const me: Glicko = { rating: 1500, deviation: SETTLED_DEVIATION, volatility: 0.06 };
  const opponent: Glicko = { rating: 1500, deviation: SETTLED_DEVIATION, volatility: 0.06 };
  const args = { matchId: 'm1', userId: 'u1', me, opponent, outcome: 1 };

  it('persists through one atomic write and returns the verdict-shaped movement', async () => {
    const { db, getStampedRating } = fakeDb();
    const expected = updateDuelRating(me, opponent, 1);

    const result = await recordDuelRating(db, args);

    expect(result).toEqual({
      before: me.rating,
      after: expected.after.rating,
      delta: expected.delta,
      placement: expected.placement,
      capped: expected.capped,
    });
    expect(getStampedRating()).toBe(expected.after.rating);
  });

  it('a retry after a successful write applies nothing twice and returns the same numbers', async () => {
    // It saved, but we thought it didn't. Trying again can't move the rating twice.
    const { db, getStampedRating } = fakeDb();

    const first = await recordDuelRating(db, args);
    const second = await recordDuelRating(db, args);

    expect(second).toEqual(first);
    expect(getStampedRating()).toBe(first!.after);
  });

  it('a persistence failure yields null rather than a fabricated rating', async () => {
    const { db, getStampedRating } = fakeDb({ failApply: true });

    const result = await recordDuelRating(db, args);

    expect(result).toBeNull();
    expect(getStampedRating()).toBeNull();
  });
});

describe('myCurrentDuelRating (the read-with-fallback shared by three call sites)', () => {
  const persisted: Glicko = { rating: 1620, deviation: 90, volatility: 0.06 };

  it('returns the persisted rating when one exists, without touching the fallback', async () => {
    const { db } = fakeDb({ existing: { userId: 'u1', games: 3, ...persisted } });
    let fallbackCalled = false;

    const result = await myCurrentDuelRating(db, 'u1', () => {
      fallbackCalled = true;
      return seedDuelRating();
    });

    expect(result).toEqual(persisted);
    expect(fallbackCalled).toBe(false);
  });

  it('calls the fallback when there is no persisted rating yet', async () => {
    const { db } = fakeDb({ existing: null });
    const fresh = seedDuelRating();

    const result = await myCurrentDuelRating(db, 'u1', () => fresh);

    expect(result).toBe(fresh);
  });
});
