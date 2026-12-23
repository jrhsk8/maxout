/**
 * Checks the ranked start levels: ranked offers one start per speed step, 0 3 6 9 12 15 18 19, and
 * a player with 10+ ranked games rated high enough cannot queue the low starts, so nobody farms the
 * beginner bots.
 */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DuelRating } from '@trainer/data';

import type { AuthUser } from '../auth/index.js';
import { fakeDuelViewDb } from '../test/duel-fakes.js';
import type { DuelChannel, DuelRealtime } from './duel-realtime.js';
import { DuelView } from './DuelView.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

const user: AuthUser = { id: 'player-1', email: 'p@example.com', isAnonymous: false };

function quietRealtime(): DuelRealtime {
  const channel = (): DuelChannel => ({
    async track() {},
    onSync() {},
    async send() {},
    onMessage() {},
    async leave() {},
  });
  return {
    joinQueue: channel,
    joinMatch: channel,
    joinChallenge: channel,
    joinLive: channel,
    joinSite: channel,
  };
}

function renderRanked(rating: Partial<DuelRating> | null) {
  return render(
    <DuelView
      db={fakeDuelViewDb({
        getUsername: async () => ({
          userId: user.id,
          username: 'level-tester',
          createdAt: '2026-07-11T00:00:00Z',
        }),
        getDuelRating: async () =>
          rating
            ? ({
                userId: user.id,
                rating: 1500,
                deviation: 80,
                volatility: 0.06,
                games: 0,
                ...rating,
              } as DuelRating)
            : null,
      })}
      realtime={quietRealtime()}
      user={user}
      onSignUp={vi.fn()}
      onSignIn={vi.fn()}
    />,
  );
}

const options = () =>
  within(screen.getByRole('radiogroup', { name: 'Start level' }))
    .getAllByRole<HTMLButtonElement>('radio')
    .map((b) => ({ level: Number(b.textContent), disabled: b.disabled }));

describe('ranked start levels', () => {
  it('offers one start per speed step', async () => {
    renderRanked(null);
    await waitFor(() =>
      expect(screen.getByRole('radiogroup', { name: 'Start level' })).toBeInTheDocument(),
    );
    expect(options().map((o) => o.level)).toEqual([0, 3, 6, 9, 12, 15, 18, 19]);
    expect(options().every((o) => !o.disabled)).toBe(true);
  });

  it('locks 0 and 3 for a player with 10+ games rated 800 or more', async () => {
    renderRanked({ rating: 900, games: 12 });
    await waitFor(() => expect(options().find((o) => o.level === 0)?.disabled).toBe(true));
    expect(options().find((o) => o.level === 3)?.disabled).toBe(true);
    expect(options().find((o) => o.level === 6)?.disabled).toBe(false);
    expect(screen.getByTestId('duel-level-lock-note')).toBeInTheDocument();
  });

  it('locks 6 and 9 too at 1200, but never before 10 ranked games', async () => {
    renderRanked({ rating: 1300, games: 12 });
    await waitFor(() => expect(options().find((o) => o.level === 9)?.disabled).toBe(true));
    expect(options().find((o) => o.level === 12)?.disabled).toBe(false);
    cleanup();
    renderRanked({ rating: 2000, games: 9 });
    await waitFor(() =>
      expect(screen.getByRole('radiogroup', { name: 'Start level' })).toBeInTheDocument(),
    );
    expect(options().every((o) => !o.disabled)).toBe(true);
  });
});
