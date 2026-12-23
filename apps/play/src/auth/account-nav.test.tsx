// @vitest-environment jsdom
/**
 * Checks moving around the site: the top bar, the address, the back button and pages that don't
 * exist.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { duelCopy } from '../copy/duel.js';
import { WORDMARK } from '../copy/shared.js';
import { fakeDuelViewDb, inertDuelRealtime } from '../test/duel-fakes.js';
import { createFakeDataAccess } from '../test/fake-data-access.js';
import { Account, type AccountDb, type AccountDuel } from './Account.js';
import type { AuthApi } from './auth.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function fakeAuth(): AuthApi {
  return {
    currentUser: vi.fn(async () => null),
    ensureAnonymousSession: vi.fn(async () => null),
    continueAsGuest: vi.fn(async () => ({ id: 'guest', email: null, isAnonymous: true })),
    onChange: vi.fn(() => () => {}),
    signInWithEmail: vi.fn(async () => {}),
    signUpWithEmail: vi.fn(async () => {}),
    signInWithProvider: vi.fn(async () => {}),
    linkEmail: vi.fn(async () => ({ pendingConfirmation: false })),
    linkWithProvider: vi.fn(async () => {}),
    resetPassword: vi.fn(async () => {}),
    verifyResetCode: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
  };
}

function emptyDb(): AccountDb {
  return createFakeDataAccess({
    async getUserRating() {
      return null;
    },
    async getUserAttemptHistory() {
      return [];
    },
    async getUserSoloGames() {
      return [];
    },
    async getMatchmadePuzzle() {
      return null;
    },
    async getPersonalBest() {
      return null;
    },
    async getPalSummary() {
      return { best: null, bestLines: 0, games: 0 };
    },
    async getPalLevelBests() {
      return [];
    },
    async getPlayerLevelPbs() {
      return [];
    },
    async getPlayerProfile() {
      return null;
    },
    async getPlayerProfileStats() {
      return {
        puzzleRating: null,
        rank: null,
        ratedCount: 0,
        solved: 0,
        accuracy: [],
        puzzleTrend: [],
        solo: {
          best: null,
          reachedLevel: null,
          maxouts: 0,
          rollovers: 0,
          startLevel: null,
          games: 0,
          lines: 0,
        },
        pbTrend: [],
        pal: { best: null, bestLines: 0, games: 0 },
      };
    },
    async getSoloLinesBest() {
      return null;
    },
    async getPuzzleRankPercentile() {
      return null;
    },
    async getUserFavorites() {
      return [];
    },
    async getPlayerRecentAttempts() {
      return [];
    },
    async getPlayerRecentSoloGames() {
      return [];
    },
  });
}

function renderAccount() {
  return (
    <Account
      db={emptyDb()}
      user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
      auth={fakeAuth()}
    />
  );
}

describe('Section nav + view switching', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('opens on Home, navigates from its cards, and the wordmark returns Home', async () => {
    const user = userEvent.setup();
    render(renderAccount());

    expect(screen.getByTestId('view-home')).toBeInTheDocument();
    const home = screen.getByTestId('view-home');
    expect(within(home).queryByText(/Console/)).not.toBeInTheDocument();

    await user.click(within(home).getByRole('button', { name: /Puzzles/ }));
    expect(screen.getByTestId('view-play')).toBeInTheDocument();
    expect(screen.queryByTestId('view-home')).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'sections' });
    expect(within(nav).queryByRole('button', { name: 'Home' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: WORDMARK }));
    expect(screen.getByTestId('view-home')).toBeInTheDocument();
  });

  it('shows the sections; Puzzles carries the Play/Drill/Review tab row', async () => {
    const user = userEvent.setup();
    render(renderAccount());

    const nav = screen.getByRole('navigation', { name: 'sections' });
    for (const label of ['Puzzles', 'Solo', 'History', 'Leaderboard']) {
      expect(within(nav).getByRole('button', { name: label })).toBeInTheDocument();
    }
    expect(within(nav).queryByRole('button', { name: 'Console' })).not.toBeInTheDocument();
    // No duel bundle wired in this test db, so the Duels section hides.
    expect(within(nav).queryByRole('button', { name: 'Duels' })).not.toBeInTheDocument();

    await user.click(within(nav).getByRole('button', { name: 'Puzzles' }));
    expect(screen.getByTestId('view-play')).toBeInTheDocument();
    const tabs = screen.getByTestId('puzzles-tabs');
    await user.click(within(tabs).getByRole('button', { name: 'Drill' }));
    expect(screen.getByTestId('view-drill')).toBeInTheDocument();
    await user.click(within(tabs).getByRole('button', { name: 'Review misses' }));
    expect(screen.getByTestId('view-review')).toBeInTheDocument();

    await user.click(within(nav).getByRole('button', { name: 'Solo' }));
    expect(screen.getByTestId('view-solo')).toBeInTheDocument();
    expect(screen.queryByTestId('puzzles-tabs')).not.toBeInTheDocument();
  });

  it('orders the nav Solo / Ranked / Puzzles / History / Leaderboard; the duel section reads "Ranked", never "Duels"', () => {
    // A duel bundle is wired so the Ranked section shows.
    const duel: AccountDuel = {
      db: {
        ...fakeDuelViewDb(),
        async getDuelRating() {
          return { userId: 'u1', rating: 1084, deviation: 80, volatility: 0.06, games: 6 };
        },
        async getUserIdByUsername() {
          return null;
        },
      },
      realtime: () => inertDuelRealtime(),
    };
    render(
      <Account
        db={emptyDb()}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
        duel={duel}
      />,
    );

    const nav = screen.getByRole('navigation', { name: 'sections' });
    const labels = within(nav)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(labels).toEqual(['Solo', 'Duels', 'Puzzles', 'History', 'Leaderboard']);
    // The section says Duels; the rated mode's word Ranked is not a bar label.
    expect(within(nav).queryByRole('button', { name: 'Ranked' })).not.toBeInTheDocument();
  });

  it('opens History from the bar; the identity chip is a plain profile door', async () => {
    const user = userEvent.setup();
    render(renderAccount());

    // History is a bar section, not a menu utility.
    const nav = screen.getByRole('navigation', { name: 'sections' });
    await user.click(within(nav).getByRole('button', { name: 'History' }));
    expect(screen.getByTestId('view-history')).toBeInTheDocument();

    const trigger = screen.getByTestId('profile-chip');
    expect(trigger).not.toHaveAttribute('aria-expanded');
    expect(trigger).not.toHaveTextContent('▾');
    await user.click(trigger);
    expect(screen.queryByTestId('account-menu')).not.toBeInTheDocument();
    expect(screen.getByTestId('view-profile')).toBeInTheDocument();
  });

  it('the standalone gear holds Settings / Console / About / Help / Sign out', async () => {
    const user = userEvent.setup();
    render(renderAccount());

    const gear = screen.getByTestId('gear-button');
    expect(gear).toHaveAttribute('aria-expanded', 'false');
    await user.click(gear);
    expect(gear).toHaveAttribute('aria-expanded', 'true');

    const menu = screen.getByTestId('gear-menu');
    expect(within(menu).getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: 'Console' })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: 'About' })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: 'Help' })).toBeInTheDocument();
    // Sign out lives here now; a signed-in gear never shows Sign in.
    expect(within(menu).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();

    await user.click(within(menu).getByRole('button', { name: 'Settings' }));
    expect(screen.getByTestId('view-controls')).toBeInTheDocument();
    expect(gear).toHaveAttribute('aria-expanded', 'false');
  });

  it('history tabs are addresses: switching modes moves the URL, a reload restores it', async () => {
    const user = userEvent.setup();
    const nav = () => screen.getByRole('navigation', { name: 'sections' });
    const { unmount } = render(renderAccount());

    // Opening History lands on the default Puzzles tab at its address.
    await user.click(within(nav()).getByRole('button', { name: 'History' }));
    expect(window.location.pathname).toBe('/history/puzzles');

    await user.click(await screen.findByRole('tab', { name: /Solo/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/history/solo'));

    // A reload restores exactly what the address says: History, Solo mode.
    unmount();
    render(renderAccount());
    expect(await screen.findByTestId('view-history')).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: /Solo/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('re-clicking the bar keeps the Leaderboard board: /leaderboard/ranked survives a nav click', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/leaderboard/ranked');
    render(renderAccount());
    expect(await screen.findByTestId('view-leaderboard')).toBeInTheDocument();

    // This used to put them back on Solo.
    const nav = screen.getByRole('navigation', { name: 'sections' });
    await user.click(within(nav).getByRole('button', { name: 'Leaderboard' }));
    await waitFor(() => expect(window.location.pathname).toBe('/leaderboard/ranked'));

    await user.click(within(nav).getByRole('button', { name: 'Solo' }));
    await user.click(within(nav).getByRole('button', { name: 'Leaderboard' }));
    await waitFor(() => expect(window.location.pathname).toBe('/leaderboard/ranked'));
  });

  it('explains itself on demand: the footer About door, the About tour, the Help rules', async () => {
    vi.stubEnv('VITE_FEEDBACK_URL', 'https://discord.gg/testinvite');
    const user = userEvent.setup();
    render(renderAccount());

    expect(screen.queryByTestId('how-it-works')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('view-home')).queryByRole('button', { name: 'About' }),
    ).not.toBeInTheDocument();

    const footer = screen.getByTestId('app-footer');
    const discord = within(footer).getByRole('link', { name: 'Discord' });
    expect(discord).toHaveAttribute('href', 'https://discord.gg/testinvite');
    expect(discord).toHaveAttribute('target', '_blank');
    expect(within(footer).getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/jrhsk8/maxout',
    );

    await user.click(within(footer).getByRole('link', { name: 'About' }));
    const about = screen.getByTestId('view-about');
    expect(about).toHaveTextContent(/You have two ratings/i);
    expect(about).toHaveTextContent('Watch');
    expect(about).toHaveTextContent('Analysis');

    await user.click(within(screen.getByTestId('app-footer')).getByRole('link', { name: 'Help' }));
    const help = screen.getByTestId('view-help');
    expect(help).toHaveTextContent(/counts as a loss/i);
    expect(help).toHaveTextContent(/StackRabbit/);
    expect(help).toHaveTextContent(/keep your ratings/i);
  });

  it('the info pages are linkable at /about and /help', async () => {
    window.history.replaceState(null, '', '/about');
    const { unmount } = render(renderAccount());
    expect(await screen.findByTestId('view-about')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/about');
    unmount();

    window.history.replaceState(null, '', '/help');
    render(renderAccount());
    expect(await screen.findByTestId('view-help')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/help');
  });

  it('/signup and /signin open the sign-up page for an anonymous visitor, /signin flipped to sign-in', async () => {
    window.history.replaceState(null, '', '/signup');
    const { unmount } = render(
      <Account
        db={emptyDb()}
        user={{ id: 'anon1', email: null, isAnonymous: true }}
        auth={fakeAuth()}
      />,
    );
    const signupPage = await screen.findByTestId('view-signup');
    expect(within(signupPage).getByRole('button', { name: 'Sign up' })).toBeInTheDocument();
    unmount();

    window.history.replaceState(null, '', '/signin');
    render(
      <Account
        db={emptyDb()}
        user={{ id: 'anon1', email: null, isAnonymous: true }}
        auth={fakeAuth()}
      />,
    );
    const page = await screen.findByTestId('view-signup');
    expect(within(page).getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('a player who already has an account sees a notice instead of the sign-up form', async () => {
    window.history.replaceState(null, '', '/signup');
    render(renderAccount());
    const signedInPage = await screen.findByTestId('view-signup');
    expect(within(signedInPage).queryByRole('button', { name: 'Sign up' })).not.toBeInTheDocument();
    expect(screen.getByText(/already signed in/i)).toBeInTheDocument();
  });

  it('opens the stats-only Profile page straight from the chip', async () => {
    const user = userEvent.setup();
    render(renderAccount());

    const trigger = screen.getByTestId('profile-chip');
    // No username claimed in this fake db, so the chip shows its neutral signed-in fallback (never
    // "Anonymous").
    expect(trigger).toHaveTextContent('Signed in');
    await user.click(trigger);
    expect(screen.getByTestId('view-profile')).toBeInTheDocument();
    expect(screen.getByTestId('profile-username')).toHaveTextContent('Anonymous');
  });

  it('blocks every view behind the username step for a signed-in player with no username', async () => {
    const user = userEvent.setup();
    let storedUsername: string | null = null;
    const duel: AccountDuel = {
      db: {
        ...fakeDuelViewDb(),
        async getUsername(userId) {
          return storedUsername
            ? { userId, username: storedUsername, createdAt: '2026-07-07T00:00:00Z' }
            : null;
        },
        async claimUsername(userId, username) {
          storedUsername = username;
          return { userId, username, createdAt: '2026-07-07T00:00:00Z' };
        },
        async getUserIdByUsername() {
          return null;
        },
      },
      realtime: () => inertDuelRealtime(),
    };
    render(
      <Account
        db={emptyDb()}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
        duel={duel}
      />,
    );

    const gate = await screen.findByTestId('username-gate');
    expect(screen.queryByTestId('view-home')).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'sections' });
    await user.click(within(nav).getByRole('button', { name: 'Puzzles' }));
    expect(screen.getByTestId('username-gate')).toBeInTheDocument();
    expect(screen.queryByTestId('view-play')).not.toBeInTheDocument();

    await user.type(within(gate).getByLabelText('Username'), 'stack-cannon');
    await user.click(within(gate).getByRole('button', { name: 'Claim' }));

    await waitFor(() =>
      expect(screen.getByTestId('profile-chip')).toHaveTextContent('stack-cannon'),
    );
    expect(screen.queryByTestId('username-gate')).not.toBeInTheDocument();
    expect(screen.getByTestId('view-play')).toBeInTheDocument();
  });

  it('never blocks an anonymous player behind the username step', async () => {
    const duel: AccountDuel = {
      db: {
        ...fakeDuelViewDb(),
        async getUserIdByUsername() {
          return null;
        },
      },
      realtime: () => inertDuelRealtime(),
    };
    render(
      <Account
        db={emptyDb()}
        user={{ id: 'anon1', email: null, isAnonymous: true }}
        auth={fakeAuth()}
        duel={duel}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('bar-guest-actions')).toBeInTheDocument());
    expect(screen.getByTestId('view-home')).toBeInTheDocument();
    expect(screen.queryByTestId('username-gate')).not.toBeInTheDocument();
  });

  it('never blocks a player who already has a username behind the username step', async () => {
    const duel: AccountDuel = {
      db: {
        ...fakeDuelViewDb(),
        async getUsername(userId) {
          return { userId, username: 'stack-cannon', createdAt: '2026-07-07T00:00:00Z' };
        },
        async getUserIdByUsername() {
          return null;
        },
      },
      realtime: () => inertDuelRealtime(),
    };
    render(
      <Account
        db={emptyDb()}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
        duel={duel}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('profile-chip')).toHaveTextContent('stack-cannon'),
    );
    expect(screen.getByTestId('view-home')).toBeInTheDocument();
    expect(screen.queryByTestId('username-gate')).not.toBeInTheDocument();
  });

  it('on Ranked, the username step blocks the queue and only one form ever shows', async () => {
    const user = userEvent.setup();
    let storedUsername: string | null = null;
    const duel: AccountDuel = {
      db: {
        ...fakeDuelViewDb(),
        async getUsername(userId) {
          return storedUsername
            ? { userId, username: storedUsername, createdAt: '2026-07-03T00:00:00Z' }
            : null;
        },
        async claimUsername(userId, username) {
          storedUsername = username;
          return { userId, username, createdAt: '2026-07-03T00:00:00Z' };
        },
        async getUserIdByUsername() {
          return null;
        },
      },
      realtime: () => inertDuelRealtime(),
    };
    window.history.replaceState(null, '', '/ranked');
    render(
      <Account
        db={emptyDb()}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
        duel={duel}
      />,
    );

    const gate = await screen.findByTestId('username-gate');
    expect(screen.queryByTestId('signup-wall')).not.toBeInTheDocument();

    await user.type(await within(gate).findByLabelText('Username'), 'stack-cannon');
    await user.click(within(gate).getByRole('button', { name: 'Claim' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Find match' })).toBeEnabled());
    expect(screen.queryByTestId('username-gate')).not.toBeInTheDocument();
    expect(screen.queryByTestId('signup-wall')).not.toBeInTheDocument();
  });

  it('the URL is the memory: navigation moves the address, a reload restores it', async () => {
    const user = userEvent.setup();
    const first = render(renderAccount());

    await user.click(screen.getByRole('button', { name: 'Puzzles' }));
    expect(window.location.pathname).toBe('/puzzles/play');
    await user.click(
      within(screen.getByTestId('puzzles-tabs')).getByRole('button', { name: 'Drill' }),
    );
    expect(window.location.pathname).toBe('/puzzles/drill');

    first.unmount();
    render(renderAccount());
    expect(screen.getByTestId('view-drill')).toBeInTheDocument();
    cleanup();

    window.history.replaceState(null, '', '/');
    render(renderAccount());
    expect(screen.getByTestId('view-home')).toBeInTheDocument();
    expect(localStorage.getItem('trainer:last-view')).toBeNull();
    expect(localStorage.getItem('trainer:history-mode')).toBeNull();
  });

  it('a cold load of a deep address opens that surface directly', async () => {
    window.history.replaceState(null, '', '/puzzles/review');
    render(renderAccount());
    expect(screen.getByTestId('view-review')).toBeInTheDocument();
  });

  it('a bare section address normalizes to its first tab without a history entry', async () => {
    window.history.replaceState(null, '', '/puzzles');
    render(renderAccount());
    expect(screen.getByTestId('view-play')).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/puzzles/play'));
  });

  it('the back button walks the trail', async () => {
    const user = userEvent.setup();
    render(renderAccount());

    await user.click(screen.getByRole('button', { name: 'Puzzles' }));
    await user.click(screen.getByRole('button', { name: 'Solo' }));
    expect(window.location.pathname).toBe('/solo');

    // The test browser doesn't do this right away, so do it by hand.
    window.history.replaceState(null, '', '/puzzles/play');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(await screen.findByTestId('view-play')).toBeInTheDocument();
  });

  it('a cold /puzzle/N address opens the Puzzles play view', async () => {
    window.history.replaceState(null, '', '/puzzle/42');
    render(renderAccount());
    expect(screen.getByTestId('view-play')).toBeInTheDocument();
    // The address is never consumed: a reload would serve the same puzzle.
    expect(window.location.pathname).toBe('/puzzle/42');
  });

  it('/player/USERNAME resolves to the public profile, or not-found for nobody', async () => {
    const duel: AccountDuel = {
      db: {
        ...fakeDuelViewDb(),
        async getUsername() {
          return { userId: 'u1', username: 'viewer', createdAt: '2026-07-07T00:00:00Z' };
        },
        async getUserIdByUsername(username: string) {
          return username === 'stack-cannon' ? 'u2' : null;
        },
      },
      realtime: () => inertDuelRealtime(),
    };

    window.history.replaceState(null, '', '/player/stack-cannon');
    const first = render(
      <Account
        db={emptyDb()}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
        duel={duel}
      />,
    );
    expect(await screen.findByTestId('view-profile')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/player/stack-cannon');
    first.unmount();

    // A username nobody claimed shows the not-found notice at the URL.
    window.history.replaceState(null, '', '/player/nobody');
    render(
      <Account
        db={emptyDb()}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
        duel={duel}
      />,
    );
    expect(await screen.findByTestId('view-not-found')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/player/nobody');
  });

  it('/player/USERNAME/puzzles serves the public history: metadata rows, no Review door (2026-07-29)', async () => {
    const user = userEvent.setup();
    const duel: AccountDuel = {
      db: {
        ...fakeDuelViewDb(),
        async getUsername() {
          return { userId: 'u1', username: 'viewer', createdAt: '2026-07-07T00:00:00Z' };
        },
        async getUserIdByUsername(username: string) {
          return username === 'stack-cannon' ? 'u2' : null;
        },
      },
      realtime: () => inertDuelRealtime(),
    };
    const db = createFakeDataAccess({
      ...emptyDb(),
      async getUserSoloGames() {
        return [
          {
            id: 'g1',
            userId: 'u2',
            startLevel: 18,
            score: 712000,
            lines: 180,
            level: 27,
            seed: null,
            source: 'clone' as const,
            backfilled: false,
            testGame: false,
            gameType: null,
            recording: null,
            playedAt: '2026-07-26T12:00:00Z',
          },
        ];
      },
      // The public metadata rows: which puzzle, when, solved, rating after.
      async getPlayerPuzzleHistory() {
        return [
          {
            id: 'a2',
            puzzleId: 'p1',
            number: 2041,
            difficulty: 1610,
            solved: true,
            ratingAfter: 1520,
            createdAt: '2026-07-28T12:00:00Z',
            tags: [],
          },
          {
            id: 'a1',
            puzzleId: 'p2',
            number: 7,
            difficulty: 1400,
            solved: false,
            ratingAfter: 1500,
            createdAt: '2026-07-27T12:00:00Z',
            tags: [],
          },
        ];
      },
    });

    window.history.replaceState(null, '', '/player/stack-cannon/puzzles');
    render(
      <Account
        db={db}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
        duel={duel}
      />,
    );

    const page = await screen.findByTestId('view-player-history');
    expect(screen.getByTestId('player-history-title')).toHaveTextContent("stack-cannon's history");
    const table = await screen.findByTestId('history-table-puzzle');
    expect(table).toHaveTextContent('#2041');
    expect(table).toHaveTextContent('#7');
    // The rating column reads the consecutive move: +20 on the newer solve.
    expect(table).toHaveTextContent('+20');
    expect(within(page).queryByRole('button', { name: /review/i })).not.toBeInTheDocument();

    await user.click(within(page).getByRole('tab', { name: /Solo/ }));
    await screen.findByTestId('history-table-solo');
    expect(screen.queryByTestId('history-compare-toggle')).not.toBeInTheDocument();
    expect(within(page).queryByRole('button', { name: /video/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId('history-select-toggle')).not.toBeInTheDocument();
  });

  it('opens the Console page from the gear door, off the bar', async () => {
    const user = userEvent.setup();
    render(renderAccount());

    const gear = screen.getByTestId('gear-button');
    await user.click(gear);
    const menu = screen.getByTestId('gear-menu');
    await user.click(within(menu).getByRole('button', { name: 'Console' }));
    expect(await screen.findByTestId('view-console')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/console');
  });

  it('hides the gear door into Console on touch-only devices, the same touch law as the page', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('any-hover: none'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const user = userEvent.setup();
      render(renderAccount());
      const gear = screen.getByTestId('gear-button');
      await user.click(gear);
      const menu = screen.getByTestId('gear-menu');
      expect(within(menu).queryByRole('button', { name: 'Console' })).not.toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it('a tablet/laptop hybrid folded into tablet posture keeps the Console gear door', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      // The main input is touch, but there's a mouse too, so console options stay.
      matches: query.includes('any-hover') ? false : query.includes('hover: none'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const user = userEvent.setup();
      render(renderAccount());
      await user.click(screen.getByTestId('gear-button'));
      const menu = screen.getByTestId('gear-menu');
      expect(within(menu).getByRole('button', { name: 'Console' })).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it('a narrowed desktop window keeps the Console gear door', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width: 900px'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const user = userEvent.setup();
      render(renderAccount());
      await user.click(screen.getByTestId('gear-button'));
      const menu = screen.getByTestId('gear-menu');
      expect(within(menu).getByRole('button', { name: 'Console' })).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it('/console on a phone shows the desktop-needed explainer at its URL', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('any-hover: none'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      window.history.replaceState(null, '', '/console');
      render(renderAccount());
      const guard = await screen.findByTestId('view-console-guard');
      expect(guard).toHaveTextContent(/computer/i);
      expect(window.location.pathname).toBe('/console');
    } finally {
      window.matchMedia = original;
    }
  });

  it('a dead address shows the not-found notice at that URL, never a bounce', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/nonsense/deep');
    render(renderAccount());

    const notice = screen.getByTestId('view-not-found');
    expect(notice).toHaveTextContent(/this page doesn't exist/i);
    expect(window.location.pathname).toBe('/nonsense/deep');

    await user.click(within(notice).getByRole('button', { name: /home/i }));
    expect(await screen.findByTestId('view-home')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });
});

describe('Guest bar and account walls', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  function renderGuest(duel?: AccountDuel) {
    return render(
      <Account
        db={emptyDb()}
        user={{ id: 'anon1', email: null, isAnonymous: true }}
        auth={fakeAuth()}
        duel={duel}
      />,
    );
  }

  it('a guest sees gear + Sign up, Sign in inside the gear, no chip, no "Anonymous" in the bar', async () => {
    const user = userEvent.setup();
    renderGuest();

    expect(screen.getByTestId('gear-button')).toBeInTheDocument();
    const actions = screen.getByTestId('bar-guest-actions');
    expect(within(actions).getByTestId('bar-signup-button')).toHaveTextContent('Sign up');
    expect(screen.queryByTestId('bar-signin-button')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('gear-button'));
    const menu = screen.getByTestId('gear-menu');
    expect(within(menu).getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('profile-chip')).not.toBeInTheDocument();
    expect(document.querySelector('header.top-bar')).not.toHaveTextContent(/anonymous/i);
  });

  it("clicking the bar's Sign up button lands on /signup", async () => {
    const user = userEvent.setup();
    renderGuest();

    await user.click(screen.getByTestId('bar-signup-button'));
    expect(await screen.findByTestId('view-signup')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/signup');
  });

  it('a signed-in player sees gear + chip; the chip opens the profile directly, no menu', async () => {
    const user = userEvent.setup();
    render(renderAccount());

    expect(screen.getByTestId('gear-button')).toBeInTheDocument();
    const trigger = screen.getByTestId('profile-chip');
    await user.click(trigger);
    expect(screen.queryByTestId('account-menu')).not.toBeInTheDocument();
    expect(screen.getByTestId('view-profile')).toBeInTheDocument();
  });

  it('/history shows the account wall for a guest; a signed-in player sees History itself', async () => {
    window.history.replaceState(null, '', '/history');
    const { unmount } = renderGuest();
    expect(await screen.findByTestId('signup-wall')).toBeInTheDocument();
    expect(screen.queryByTestId('view-history')).not.toBeInTheDocument();
    unmount();

    window.history.replaceState(null, '', '/history');
    render(renderAccount());
    expect(await screen.findByTestId('view-history')).toBeInTheDocument();
    expect(screen.queryByTestId('signup-wall')).not.toBeInTheDocument();
  });

  it('/console shows the account wall for a guest, before any feed verify', async () => {
    window.history.replaceState(null, '', '/console');
    renderGuest();
    expect(await screen.findByTestId('signup-wall')).toBeInTheDocument();
    expect(screen.queryByTestId('view-console')).not.toBeInTheDocument();
  });

  it('/profile shows the account wall for a guest, so "Anonymous" never prints', async () => {
    window.history.replaceState(null, '', '/profile');
    renderGuest();
    expect(await screen.findByTestId('signup-wall')).toBeInTheDocument();
    expect(screen.queryByTestId('view-profile')).not.toBeInTheDocument();
    expect(screen.queryByText('Anonymous')).not.toBeInTheDocument();
  });

  it('Puzzles Drill and Review tabs wall their content for a guest; the tab row stays clickable', async () => {
    const user = userEvent.setup();
    renderGuest();

    await user.click(screen.getByRole('button', { name: 'Puzzles' }));
    const tabs = screen.getByTestId('puzzles-tabs');

    await user.click(within(tabs).getByRole('button', { name: 'Drill' }));
    expect(await screen.findByTestId('signup-wall')).toBeInTheDocument();
    // View-drill still wraps the tab's content (the wall itself); DrillMode's own picker is what
    // must not render.
    expect(screen.queryByTestId('drill-picker')).not.toBeInTheDocument();

    await user.click(within(tabs).getByRole('button', { name: 'Review misses' }));
    expect(await screen.findByTestId('signup-wall')).toBeInTheDocument();
    expect(screen.queryByTestId('puzzle-ready')).not.toBeInTheDocument();

    await user.click(within(tabs).getByRole('button', { name: 'Play' }));
    expect(screen.queryByTestId('signup-wall')).not.toBeInTheDocument();
  });

  it('only the Ranked tab asks a guest to sign up', async () => {
    const user = userEvent.setup();
    const duel: AccountDuel = {
      db: {
        ...fakeDuelViewDb(),
        async getUserIdByUsername() {
          return null;
        },
      },
      realtime: () => inertDuelRealtime(),
    };
    renderGuest(duel);

    await user.click(screen.getByRole('button', { name: 'Duels' }));
    expect(await screen.findByTestId('duel-bot-picker')).toBeInTheDocument();
    expect(screen.queryByTestId('signup-wall')).not.toBeInTheDocument();
    await user.click(
      within(screen.getByTestId('view-duels')).getByRole('button', { name: 'Ranked' }),
    );
    expect(await screen.findByTestId('signup-wall')).toBeInTheDocument();

    await user.click(
      within(screen.getByTestId('view-duels')).getByRole('button', { name: 'Watch' }),
    );
    expect(screen.queryByTestId('signup-wall')).not.toBeInTheDocument();
    expect(await screen.findByText(duelCopy.lookingForLiveMatches)).toBeInTheDocument();
  });

  it("the wall's Sign up button navigates to /signup from a walled surface", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/history');
    renderGuest();

    const wall = await screen.findByTestId('signup-wall');
    await user.click(within(wall).getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByTestId('view-signup')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/signup');
  });
});
