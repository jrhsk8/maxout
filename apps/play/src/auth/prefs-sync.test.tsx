// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { UserPrefs } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { Account, type AccountDb } from './Account.js';
import type { AuthApi } from './auth.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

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

function prefsDb(initial: UserPrefs | null, upserts: UserPrefs[]): AccountDb {
  return createFakeDataAccess({
    async getPlayerRecentSoloGames() {
      return [];
    },
    async getUserAttempts() {
      return [];
    },
    async getUserRating() {
      return null;
    },
    async getUserPrefs() {
      return initial;
    },
    async upsertUserPrefs(p) {
      upserts.push(p);
      return p;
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
    async getPlayerProfile() {
      return null;
    },
  });
}

describe('Controls prefs sync', () => {
  it('loads saved bindings on sign-in and persists a rebind', async () => {
    const user = userEvent.setup();
    const upserts: UserPrefs[] = [];
    const db = prefsDb({ userId: 'u1', bindings: { 'rotate-cw': 'k' } }, upserts);

    render(
      <Account
        db={db}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
      />,
    );

    await user.click(screen.getByTestId('gear-button'));
    await user.click(screen.getByRole('button', { name: 'Settings' }));

    // The saved binding loaded: rotate-cw shows K, not the default X.
    await waitFor(() =>
      expect(screen.getByLabelText('Rebind Rotate clockwise')).toHaveTextContent('K'),
    );

    await user.click(screen.getByLabelText('Rebind Move left'));
    await user.keyboard('q');

    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0].bindings['move-left']).toBe('q');
    expect(upserts[0].bindings['rotate-cw']).toBe('k');
    expect(screen.getByLabelText('Rebind Move left')).toHaveTextContent('Q');
  });

  it('loads the saved mute pref and persists a toggle, preserving bindings', async () => {
    const user = userEvent.setup();
    const upserts: UserPrefs[] = [];
    const db = prefsDb({ userId: 'u1', bindings: { 'rotate-cw': 'k' }, muted: true }, upserts);

    render(
      <Account
        db={db}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
      />,
    );
    await user.click(screen.getByTestId('gear-button'));
    await user.click(screen.getByRole('button', { name: 'Settings' }));

    const toggle = () => screen.getByTestId('control-sound').querySelector('input')!;
    await waitFor(() => expect(toggle()).not.toBeChecked());

    await user.click(toggle());
    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0].muted).toBe(false);
    expect(upserts[0].bindings['rotate-cw']).toBe('k');
  });
});
