/** Checks the ranked gate against the `duel_config.allow_guest_ranked` testing switch. */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { duelCopy } from '../copy/duel.js';
import { fakeDuelViewDb, inertDuelRealtime } from '../test/duel-fakes.js';
import { DuelView, type DuelViewDb } from './DuelView.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

const fakeDb = fakeDuelViewDb;
const fakeRealtime = inertDuelRealtime;

const guestUser = { id: 'guest-uuid-1234', email: null, isAnonymous: true };

function renderView(db: DuelViewDb) {
  return render(
    <DuelView
      db={db}
      realtime={fakeRealtime()}
      user={guestUser}
      onSignUp={vi.fn()}
      onSignIn={vi.fn()}
    />,
  );
}

describe('ranked gate vs the guest testing switch (duel_config.allow_guest_ranked)', () => {
  it('flag off: a guest gets the two things that work for them and the account wall, never the dead queue form', async () => {
    const user = userEvent.setup();
    renderView(fakeDb());

    expect(await screen.findByTestId('signup-wall')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Find match' })).not.toBeInTheDocument();
    // Console needs a linked account too: a blocked guest never sees the choice to play from one.
    expect(screen.queryByTestId('duel-play-on')).not.toBeInTheDocument();

    // Both doors open the tab they name, and each works without an account.
    await user.click(screen.getByRole('button', { name: duelCopy.guestWatchButton }));
    expect(screen.getByRole('button', { name: duelCopy.tabWatch })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await user.click(screen.getByRole('button', { name: duelCopy.tabPlay }));
    await user.click(screen.getByRole('button', { name: duelCopy.guestFriendlyButton }));
    expect(
      await screen.findByRole('button', { name: duelCopy.challengeFriendButton }),
    ).toBeEnabled();
  });

  it('flag on: a guest with an already-claimed username goes straight to the queue, no wall, toggle back', async () => {
    renderView(
      fakeDb({
        getDuelConfig: async () => ({ allowGuestRanked: true }),
        getUsername: async () => ({
          userId: guestUser.id,
          username: 'returning-guest',
          createdAt: '2026-07-03T00:00:00Z',
        }),
      }),
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'Find match' })).toBeEnabled());
    expect(screen.queryByTestId('signup-wall')).not.toBeInTheDocument();
    // Admitted by the flag (not a blocked guest anymore): the toggle is back.
    expect(screen.getByTestId('duel-play-on')).toBeInTheDocument();
  });

  it('Leave queue actually leaves: the queue screen does not resurrect', async () => {
    const user = userEvent.setup();
    renderView(
      fakeDb({
        getDuelConfig: async () => ({ allowGuestRanked: true }),
        getUsername: async () => ({
          userId: guestUser.id,
          username: 'queue-tester',
          createdAt: '2026-07-03T00:00:00Z',
        }),
      }),
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'Find match' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Find match' }));
    expect(await screen.findByTestId('duel-queued')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Leave queue' }));
    expect(await screen.findByTestId('duel-queue-form')).toBeInTheDocument();

    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(screen.getByTestId('duel-queue-form')).toBeInTheDocument();
    expect(screen.queryByTestId('duel-queued')).not.toBeInTheDocument();
  });
});
