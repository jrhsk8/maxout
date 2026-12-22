/** The cap and the best-of format ride the share link so both sides lock the same terms. */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AuthUser } from '../auth/index.js';
import { fakeDuelViewDb } from '../test/duel-fakes.js';
import type { DuelChannel, DuelRealtime } from './duel-realtime.js';
import { DuelView } from './DuelView.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

const user: AuthUser = { id: 'guest-uuid-1234', email: null, isAnonymous: true };

function idleRealtime(): DuelRealtime {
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

function renderView(initial: Parameters<typeof DuelView>[0]['initial'] = null) {
  return render(
    <DuelView
      db={fakeDuelViewDb({
        getDuelConfig: async () => ({ allowGuestRanked: true }),
        getUsername: async () => ({
          userId: user.id,
          username: 'friendly-tester',
          createdAt: '2026-07-11T00:00:00Z',
        }),
      })}
      realtime={idleRealtime()}
      user={user}
      onSignUp={vi.fn()}
      onSignIn={vi.fn()}
      initial={initial}
    />,
  );
}

describe('the Friendly tab', () => {
  it('adds Friendly between Play and Watch, and the ranked form loses the challenge options', async () => {
    renderView();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find match' })).toBeEnabled());
    const tabs = within(screen.getByRole('navigation', { name: 'duel sections' }));
    expect(
      [tabs.getByText('Play'), tabs.getByText('Friendly'), tabs.getByText('Watch')].length,
    ).toBe(3);
    expect(screen.queryByRole('button', { name: 'Challenge a friend' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Game type' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Level cap' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Format' })).not.toBeInTheDocument();
  });

  it('the Friendly form carries game type, format, and cap, and the link carries the picks', async () => {
    renderView();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find match' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Friendly' }));

    expect(screen.getByRole('radiogroup', { name: 'Game type' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Format' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Level cap' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Find match' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Opponents' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: /Best of 5/ }));
    await userEvent.click(screen.getByRole('radio', { name: /39 cap/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Challenge a friend' }));
    const link = await screen.findByTestId('duel-challenge-link');
    expect(link).toHaveTextContent('cap=39');
    expect(link).toHaveTextContent('fmt=bo5');
  });

  it('a single-game friendly link carries no fmt at all', async () => {
    renderView();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find match' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Friendly' }));
    await userEvent.click(screen.getByRole('button', { name: 'Challenge a friend' }));
    const link = await screen.findByTestId('duel-challenge-link');
    expect(link).not.toHaveTextContent('fmt=');
  });

  it('a PAL friendly offers the 29 cap instead of 39, and the link carries both flags', async () => {
    renderView();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find match' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Friendly' }));

    await userEvent.click(screen.getByRole('radio', { name: /PAL/ }));
    // On PAL the limit is 29, not 39.
    expect(screen.queryByRole('radio', { name: /39 cap/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /29 cap/ }));
    await userEvent.click(screen.getByRole('radio', { name: /Best of 7/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Challenge a friend' }));
    const link = await screen.findByTestId('duel-challenge-link');
    expect(link).toHaveTextContent('pal=1');
    expect(link).toHaveTextContent('cap=29');
    expect(link).toHaveTextContent('fmt=bo7');
  });

  it('a challenge share link lands on the Friendly tab', async () => {
    renderView({
      challenge: { token: 'tok-land1', level: 15, pal: false, cap: 39, format: 'bo3' },
      matchId: null,
      setId: null,
    });
    const tabs = await screen.findByRole('navigation', { name: 'duel sections' });
    await waitFor(() =>
      expect(within(tabs).getByText('Friendly').closest('button')).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
  });
});
