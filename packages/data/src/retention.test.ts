/** Checks the pure retention-prune predicate. */
import { describe, expect, it } from 'vitest';

import type { PlayerPbSummary, ProtectableRow, RetentionSubscription } from './retention.js';
import {
  FREE_REPLAY_WINDOW_DAYS,
  isProtectedRow,
  LAPSE_GRACE_DAYS,
  shouldPrune,
} from './retention.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-07-15T00:00:00.000Z');

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * DAY_MS);
}

function sub(partial: Partial<RetentionSubscription>): RetentionSubscription {
  return { status: 'active', currentPeriodEnd: null, cancelAt: null, ...partial };
}

describe('shouldPrune', () => {
  it('never prunes a row with no subscription that is still inside the free window', () => {
    const row = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS - 1) };
    expect(shouldPrune(row, null, NOW)).toBe(false);
  });

  it('prunes a row with no subscription once strictly older than the free window', () => {
    const row = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 1) };
    expect(shouldPrune(row, null, NOW)).toBe(true);
  });

  it('never prunes an active member, no matter how old the row', () => {
    const row = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 500) };
    expect(shouldPrune(row, sub({ status: 'active' }), NOW)).toBe(false);
  });

  it('never prunes a trialing member', () => {
    const row = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 500) };
    expect(shouldPrune(row, sub({ status: 'trialing' }), NOW)).toBe(false);
  });

  it('never prunes a past_due member (mid payment-retry, still has access)', () => {
    const row = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 500) };
    expect(shouldPrune(row, sub({ status: 'past_due' }), NOW)).toBe(false);
  });

  it('never prunes a comped member', () => {
    const row = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 500) };
    expect(shouldPrune(row, sub({ status: 'comped' }), NOW)).toBe(false);
  });

  it('a canceled member inside the lapse grace keeps everything, even a row older than the free window', () => {
    const lapsedAt = daysAgo(LAPSE_GRACE_DAYS - 1);
    const row = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 500) };
    const subscription = sub({ status: 'canceled', cancelAt: lapsedAt, currentPeriodEnd: null });
    expect(shouldPrune(row, subscription, NOW)).toBe(false);
  });

  it('a canceled member past the grace deadline prunes rows older than the free window', () => {
    const lapsedAt = daysAgo(LAPSE_GRACE_DAYS + 5);
    const oldRow = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 1) };
    const recentRow = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS - 1) };
    const subscription = sub({ status: 'canceled', cancelAt: lapsedAt, currentPeriodEnd: null });
    expect(shouldPrune(oldRow, subscription, NOW)).toBe(true);
    expect(shouldPrune(recentRow, subscription, NOW)).toBe(false);
  });

  it('falls back to currentPeriodEnd as the lapse date when cancelAt is unset', () => {
    const periodEnd = daysAgo(LAPSE_GRACE_DAYS + 5);
    const oldRow = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 1) };
    const subscription = sub({ status: 'canceled', cancelAt: null, currentPeriodEnd: periodEnd });
    expect(shouldPrune(oldRow, subscription, NOW)).toBe(true);
  });

  it('a canceled subscription with no known lapse date starts the grace clock now, never immediately pruning', () => {
    const veryOldRow = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 500) };
    const subscription = sub({ status: 'canceled', cancelAt: null, currentPeriodEnd: null });
    expect(shouldPrune(veryOldRow, subscription, NOW)).toBe(false);
  });

  it('boundary: exactly at the grace deadline still keeps everything (inclusive)', () => {
    const lapsedAt = daysAgo(LAPSE_GRACE_DAYS); // now === lapse + grace, exactly
    const oldRow = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 500) };
    const subscription = sub({ status: 'canceled', cancelAt: lapsedAt, currentPeriodEnd: null });
    expect(shouldPrune(oldRow, subscription, NOW)).toBe(false);
  });

  it('boundary: one millisecond past the grace deadline applies the free window', () => {
    const lapsedAt = new Date(NOW.getTime() - LAPSE_GRACE_DAYS * DAY_MS - 1);
    const oldRow = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 500) };
    const subscription = sub({ status: 'canceled', cancelAt: lapsedAt, currentPeriodEnd: null });
    expect(shouldPrune(oldRow, subscription, NOW)).toBe(true);
  });

  it('boundary: a row exactly FREE_REPLAY_WINDOW_DAYS old is not yet "older than" the window', () => {
    const row = { createdAt: new Date(NOW.getTime() - FREE_REPLAY_WINDOW_DAYS * DAY_MS) };
    expect(shouldPrune(row, null, NOW)).toBe(false);
  });

  it('boundary: a row one millisecond past the window edge prunes', () => {
    const row = { createdAt: new Date(NOW.getTime() - FREE_REPLAY_WINDOW_DAYS * DAY_MS - 1) };
    expect(shouldPrune(row, null, NOW)).toBe(true);
  });

  it('accepts plain ISO date strings, not just Date instances', () => {
    const row = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 1).toISOString() };
    expect(shouldPrune(row, null, NOW)).toBe(true);
  });

  it('fails closed (never prunes) on a malformed row timestamp', () => {
    const row = { createdAt: 'not-a-real-date' };
    expect(shouldPrune(row, null, NOW)).toBe(false);
  });

  it('never prunes a protected row, no matter how old or how far past grace', () => {
    const row = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 500), protected: true };
    expect(shouldPrune(row, null, NOW)).toBe(false);
    const lapsedAt = daysAgo(LAPSE_GRACE_DAYS + 5);
    const subscription = sub({ status: 'canceled', cancelAt: lapsedAt, currentPeriodEnd: null });
    expect(shouldPrune(row, subscription, NOW)).toBe(false);
  });

  it('protected: false or absent behaves exactly as before', () => {
    const oldRow = { createdAt: daysAgo(FREE_REPLAY_WINDOW_DAYS + 1) };
    expect(shouldPrune({ ...oldRow, protected: false }, null, NOW)).toBe(true);
    expect(shouldPrune(oldRow, null, NOW)).toBe(true);
  });
});

function protectableRow(partial: Partial<ProtectableRow>): ProtectableRow {
  return { userId: 'u1', startLevel: 19, score: 500_000, lines: 100, ...partial };
}

function pbSummary(partial: Partial<PlayerPbSummary>): PlayerPbSummary {
  return { byLevel: new Map(), bestLines: Number.MAX_SAFE_INTEGER, ...partial };
}

describe('isProtectedRow', () => {
  it('a favorited row is protected outright, even with no PB record at all', () => {
    const row = protectableRow({});
    expect(isProtectedRow(row, true, undefined)).toBe(true);
  });

  it('a row scoring exactly its level PB is protected', () => {
    const row = protectableRow({ startLevel: 19, score: 500_000 });
    const pb = pbSummary({ byLevel: new Map([[19, 500_000]]) });
    expect(isProtectedRow(row, false, pb)).toBe(true);
  });

  it('a row scoring one point below its level PB is not protected on that ground', () => {
    const row = protectableRow({ startLevel: 19, score: 499_999, lines: 0 });
    const pb = pbSummary({ byLevel: new Map([[19, 500_000]]) });
    expect(isProtectedRow(row, false, pb)).toBe(false);
  });

  it('a row matching the deepest run by lines is protected, regardless of its score', () => {
    const row = protectableRow({ startLevel: 19, score: 0, lines: 230 });
    const pb = pbSummary({ byLevel: new Map(), bestLines: 230 });
    expect(isProtectedRow(row, false, pb)).toBe(true);
  });

  it('a player with no PB record at all is never protected on PB grounds', () => {
    const row = protectableRow({});
    expect(isProtectedRow(row, false, undefined)).toBe(false);
  });

  it('a level PB at a different start level does not protect this row', () => {
    const row = protectableRow({ startLevel: 19, score: 999_999, lines: 0 });
    const pb = pbSummary({ byLevel: new Map([[18, 500_000]]), bestLines: 300 });
    expect(isProtectedRow(row, false, pb)).toBe(false);
  });
});
