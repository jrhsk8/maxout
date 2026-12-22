/**
 * Checks that a match cut off by a refresh still gets a result the next time the player opens
 * Duels.
 */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NewDuelResult } from '@trainer/data';

import type { AuthUser } from '../auth/index.js';
import { fakeDuelViewDb, inertDuelRealtime } from '../test/duel-fakes.js';
import { DuelView, type DuelViewDb } from './DuelView.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const user: AuthUser = { id: 'user-1', email: 'a@b.c', isAnonymous: false };

function fakeDb(overrides: Partial<DuelViewDb> = {}): DuelViewDb {
  return fakeDuelViewDb({
    async getUsername() {
      return { userId: user.id, username: 'ace', createdAt: '2026-07-05T00:00:00Z' };
    },
    ...overrides,
  });
}

const fakeRealtime = inertDuelRealtime;

const marker = {
  matchId: 'match-lost',
  opponentHandle: 'prof',
  startLevel: 18,
  rated: true,
  source: 'clone',
  score: 41_360,
  lines: 32,
  level: 20,
};

describe('pending-match reconciliation on the Duel screen', () => {
  it('writes the abandoned row from the marker and tells the player', async () => {
    localStorage.setItem('duel-pending-match', JSON.stringify(marker));
    const inserted: NewDuelResult[] = [];
    const db = fakeDb({
      async insertDuelResult(result) {
        inserted.push(result);
      },
    });
    render(
      <DuelView
        db={db}
        realtime={fakeRealtime()}
        user={user}
        onSignUp={vi.fn()}
        onSignIn={vi.fn()}
      />,
    );

    await waitFor(() => expect(inserted).toHaveLength(1));
    expect(inserted[0]).toMatchObject({
      matchId: 'match-lost',
      userId: user.id,
      endReason: 'abandoned',
      score: 41_360,
      lines: 32,
      level: 20,
      source: 'clone',
    });
    expect(await screen.findByTestId('duel-abandon-notice')).toHaveTextContent(/prof/);
    expect(await screen.findByTestId('duel-abandon-notice')).toHaveTextContent(
      /rating didn't change/i,
    );
    await waitFor(() => expect(localStorage.getItem('duel-pending-match')).toBeNull());
  });

  it('a started rated marker reconciles as a rated loss', async () => {
    const glicko = { rating: 1500, deviation: 350, volatility: 0.06 };
    localStorage.setItem(
      'duel-pending-match',
      JSON.stringify({
        ...marker,
        started: true,
        ratings: { me: glicko, opponent: { ...glicko, rating: 1600 } },
      }),
    );
    const inserted: NewDuelResult[] = [];
    const applied: number[] = [];
    const db = fakeDb({
      async insertDuelResult(result) {
        inserted.push(result);
      },
      async applyDuelRating(_matchId, _userId, rating) {
        applied.push(rating.rating);
        return true;
      },
    });
    render(
      <DuelView
        db={db}
        realtime={fakeRealtime()}
        user={user}
        onSignUp={vi.fn()}
        onSignIn={vi.fn()}
      />,
    );

    await waitFor(() => expect(inserted).toHaveLength(1));
    expect(inserted[0]).toMatchObject({ matchId: 'match-lost', endReason: 'abandoned' });
    await waitFor(() => expect(applied).toHaveLength(1));
    expect(applied[0]).toBeLessThan(1500);
    const notice = await screen.findByTestId('duel-abandon-notice');
    expect(notice).toHaveTextContent(/counts as a loss/i);
    await waitFor(() => expect(localStorage.getItem('duel-pending-match')).toBeNull());
  });

  it('a result row that already exists reconciles silently (row written by leave())', async () => {
    localStorage.setItem('duel-pending-match', JSON.stringify(marker));
    const db = fakeDb({
      async insertDuelResult() {
        throw new Error('duplicate key value violates unique constraint (23505)');
      },
    });
    render(
      <DuelView
        db={db}
        realtime={fakeRealtime()}
        user={user}
        onSignUp={vi.fn()}
        onSignIn={vi.fn()}
      />,
    );

    await waitFor(() => expect(localStorage.getItem('duel-pending-match')).toBeNull());
    expect(screen.queryByTestId('duel-abandon-notice')).not.toBeInTheDocument();
  });

  it('repairs a finished game whose write failed as the real finish, not an abandon', async () => {
    localStorage.setItem(
      'duel-pending-match',
      JSON.stringify({ ...marker, endReason: 'topout', verifiedOpponent: true }),
    );
    const inserted: NewDuelResult[] = [];
    const verifyFlags: Array<{ matchId: string; userId: string }> = [];
    const db = fakeDb({
      async insertDuelResult(result) {
        inserted.push(result);
      },
      async updateDuelResult(matchId, resultUserId, patch) {
        if (patch.verifiedOpponent) verifyFlags.push({ matchId, userId: resultUserId });
      },
    });
    render(
      <DuelView
        db={db}
        realtime={fakeRealtime()}
        user={user}
        onSignUp={vi.fn()}
        onSignIn={vi.fn()}
      />,
    );

    await waitFor(() => expect(inserted).toHaveLength(1));
    expect(inserted[0]).toMatchObject({
      matchId: 'match-lost',
      userId: user.id,
      endReason: 'topout',
      score: 41_360,
    });
    await waitFor(() => expect(verifyFlags).toHaveLength(1));
    expect(verifyFlags[0]).toEqual({ matchId: 'match-lost', userId: user.id });
    // The player is told the game was recorded late, not that they abandoned it.
    const notice = await screen.findByTestId('duel-abandon-notice');
    expect(notice).toHaveTextContent(/saved now/i);
    expect(notice).not.toHaveTextContent(/abandoned/i);
    await waitFor(() => expect(localStorage.getItem('duel-pending-match')).toBeNull());
  });
});
