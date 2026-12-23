/** Checks the shared-replay-link fix. */
// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DuelMatchRecord, DuelResult, DuelSetRecord } from '@trainer/data';

import type { AuthUser } from '../auth/index.js';
import { fakeDuelViewDb, inertDuelRealtime } from '../test/duel-fakes.js';
import { DuelView, type DuelViewDb } from './DuelView.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

const fakeRealtime = inertDuelRealtime;

// A viewer who was never in either game.
const stranger: AuthUser = { id: 'stranger-uuid-9999', email: null, isAnonymous: true };

function result(over: Partial<DuelResult> & { userId: string }): DuelResult {
  return {
    matchId: 'm',
    inputs: 'AAAA',
    score: 0,
    lines: 0,
    level: 18,
    endReason: 'topout',
    source: 'clone',
    verifiedOpponent: true,
    ratingAfter: null,
    createdAt: '2026-07-15T00:05:00.000Z',
    ...over,
  };
}

function finishedMatch(
  id: string,
  over: { myScore?: number; oppScore?: number; setId?: string | null; gameNumber?: number } = {},
): DuelMatchRecord {
  return {
    match: {
      id,
      seed: '00FF00',
      startLevel: 18,
      capLevel: 49,
      source: 'clone',
      playerA: 'u1',
      playerB: 'u2',
      ratings: {
        a: { rating: 1500, deviation: 60, volatility: 0.06 },
        b: { rating: 1500, deviation: 60, volatility: 0.06 },
      },
      rated: true,
      region: 'ntsc',
      botKey: null,
      botGameId: null,
      botScore: null,
      setId: over.setId ?? null,
      gameNumber: over.gameNumber ?? 1,
      createdAt: '2026-07-15T00:00:00.000Z',
    },
    results: [
      result({ matchId: id, userId: 'u1', score: over.myScore ?? 600_000 }),
      result({ matchId: id, userId: 'u2', score: over.oppScore ?? 300_000 }),
    ],
  };
}

function renderView(db: Partial<DuelViewDb>, initial: { matchId?: string; setId?: string }) {
  return render(
    <DuelView
      db={fakeDuelViewDb(db)}
      realtime={fakeRealtime()}
      user={stranger}
      onSignUp={vi.fn()}
      onSignIn={vi.fn()}
      initial={{ challenge: null, matchId: initial.matchId ?? null, setId: initial.setId ?? null }}
    />,
  );
}

describe('a stranger opening a shared /match/ID link', () => {
  it('opens the theater right away, with both real boards, instead of refusing the log', async () => {
    const record = finishedMatch('m1');
    renderView({ getDuelMatch: async (id) => (id === 'm1' ? record : null) }, { matchId: 'm1' });

    const theater = await screen.findByTestId('duel-replay');
    expect(theater).toBeInTheDocument();
    expect(screen.queryByTestId('duel-queue-form')).not.toBeInTheDocument();
  });

  it('still holds a genuinely still-live match on the play surface, not a stranger-relative guess', async () => {
    // Uses the real time, because an old match stops being pending.
    const base = finishedMatch('m2').match;
    const half: DuelMatchRecord = {
      match: { ...base, createdAt: new Date().toISOString() },
      results: [result({ matchId: 'm2', userId: 'u1', score: 400_000 })],
    };
    renderView({ getDuelMatch: async (id) => (id === 'm2' ? half : null) }, { matchId: 'm2' });

    expect(await screen.findByTestId('duel-bot-picker')).toBeInTheDocument();
    expect(screen.queryByTestId('duel-replay')).not.toBeInTheDocument();
  });
});

describe('a stranger opening a shared /set/ID link', () => {
  it('shows the real standing and plays every saved game, instead of 0-0 with no replays', async () => {
    const setRecord: DuelSetRecord = {
      set: {
        id: 's1',
        format: 'bo3',
        playerA: 'u1',
        playerB: 'u2',
        aWins: 2,
        bWins: 1,
        status: 'complete',
        createdAt: '2026-07-15T00:00:00.000Z',
        updatedAt: '2026-07-15T00:20:00.000Z',
      },
      games: [
        finishedMatch('g1', { myScore: 400_000, oppScore: 500_000, setId: 's1', gameNumber: 1 }),
        finishedMatch('g2', { myScore: 600_000, oppScore: 300_000, setId: 's1', gameNumber: 2 }),
        finishedMatch('g3', { myScore: 700_000, oppScore: 650_000, setId: 's1', gameNumber: 3 }),
      ],
    };
    renderView(
      {
        getDuelSet: async (id) => (id === 's1' ? setRecord : null),
        getUsernames: async () =>
          new Map([
            ['u1', 'alice'],
            ['u2', 'bob'],
          ]),
      },
      { setId: 's1' },
    );

    const theater = await screen.findByTestId('duel-set-replay');
    expect(theater).toHaveTextContent('Game 1 of 3');
    expect(within(theater).getByTestId('duel-set-replay-standing')).toHaveTextContent('0 - 1');
    expect(await screen.findByTestId('duel-replay')).toBeInTheDocument();
    expect(screen.queryByText(/no saved replay/i)).not.toBeInTheDocument();

    await screen.findByText('alice');
    await screen.findByText('bob');
  });
});
