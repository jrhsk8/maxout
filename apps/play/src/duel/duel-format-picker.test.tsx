/**
 * Checks the format surfaces: ranked is single games only, so the queue form has no format pick and
 * every queue ticket reads Bo1; the Friendly form owns the best-of pick and the choice rides the
 * challenge ticket, where pairing matches formats.
 */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AuthUser } from '../auth/index.js';
import { fakeDuelViewDb } from '../test/duel-fakes.js';
import type { DuelChannel, DuelRealtime } from './duel-realtime.js';
import { DuelView } from './DuelView.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

const user: AuthUser = { id: 'guest-uuid-1234', email: null, isAnonymous: true };

function trackingRealtime(queueTickets: unknown[], challengeTickets: unknown[]): DuelRealtime {
  const channel = (into: unknown[] | null): DuelChannel => ({
    async track(payload) {
      into?.push(payload);
    },
    onSync() {},
    async send() {},
    onMessage() {},
    async leave() {},
  });
  return {
    joinQueue: () => channel(queueTickets),
    joinMatch: () => channel(null),
    joinChallenge: () => channel(challengeTickets),
    joinLive: () => channel(null),
    joinSite: () => channel(null),
  };
}

function renderQueueForm(queueTickets: unknown[], challengeTickets: unknown[] = []) {
  return render(
    <DuelView
      db={fakeDuelViewDb({
        getDuelConfig: async () => ({ allowGuestRanked: true }),
        getUsername: async () => ({
          userId: user.id,
          username: 'fmt-tester',
          createdAt: '2026-07-11T00:00:00Z',
        }),
      })}
      realtime={trackingRealtime(queueTickets, challengeTickets)}
      user={user}
      onSignUp={vi.fn()}
      onSignIn={vi.fn()}
    />,
  );
}

describe('format surfaces', () => {
  it('ranked offers no format pick and always queues a single game', async () => {
    const tickets: { format?: string }[] = [];
    renderQueueForm(tickets);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find match' })).toBeEnabled());
    expect(screen.queryByRole('radiogroup', { name: 'Format' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Best of/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Find match' }));
    await waitFor(() => expect(tickets.length).toBeGreaterThan(0));
    expect(tickets[0].format).toBe('bo1');
  });

  it('the Friendly form offers single game through Bo7 and the pick rides the challenge ticket', async () => {
    const challengeTickets: { format?: string }[] = [];
    renderQueueForm([], challengeTickets);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find match' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Friendly' }));
    for (const name of ['Single game', 'Best of 3', 'Best of 5', 'Best of 7']) {
      expect(screen.getByRole('radio', { name: new RegExp(name) })).toBeInTheDocument();
    }
    await userEvent.click(screen.getByRole('radio', { name: /Best of 5/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Challenge a friend' }));
    await waitFor(() => expect(challengeTickets.length).toBeGreaterThan(0));
    expect(challengeTickets[0].format).toBe('bo5');
  });
});
