// @vitest-environment jsdom
/** Checks guest accounts: everyone gets one, and it's kept when they come back. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSupabaseClient, type DataAccess, maybeSupabaseCreds } from '@trainer/data';

import { Authenticated } from '../App.js';
import { createFakeDataAccess } from '../test/fake-data-access.js';
import { type AuthApi, type AuthUser, createAuth } from './index.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function fakeAuth(user: AuthUser | null): AuthApi {
  return {
    currentUser: vi.fn(async () => user),
    ensureAnonymousSession: vi.fn(async () => user),
    continueAsGuest: vi.fn(async () => user ?? { id: 'guest', email: null, isAnonymous: true }),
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

function emptyDb(): DataAccess {
  return createFakeDataAccess({
    async getUserAttempts() {
      return [];
    },
    async getUserRating() {
      return null;
    },
    async getPlayerProfile() {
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
  });
}

describe('createAuth.ensureAnonymousSession', () => {
  it('returns the existing user without a new anonymous sign-in', async () => {
    const signInAnonymously = vi.fn();
    const client = fromPartial<SupabaseClient>({
      auth: {
        getUser: async () => ({ data: { user: { id: 'existing', email: 'a@b.com' } } }),
        signInAnonymously,
      },
    });
    const auth = createAuth(client);
    const user = await auth.ensureAnonymousSession();
    expect(user).toEqual({ id: 'existing', email: 'a@b.com', isAnonymous: false, createdAt: null });
    expect(signInAnonymously).not.toHaveBeenCalled();
  });

  it('signs in anonymously when there is no session', async () => {
    const client = fromPartial<SupabaseClient>({
      auth: {
        getUser: async () => ({ data: { user: null } }),
        signInAnonymously: async () => ({
          data: { user: { id: 'anon', email: null, is_anonymous: true } },
          error: null,
        }),
      },
    });
    const auth = createAuth(client);
    const user = await auth.ensureAnonymousSession();
    expect(user).toEqual({ id: 'anon', email: null, isAnonymous: true, createdAt: null });
  });

  it('returns null when anonymous sign-ins are disabled', async () => {
    const client = fromPartial<SupabaseClient>({
      auth: {
        getUser: async () => ({ data: { user: null } }),
        signInAnonymously: async () => ({
          data: { user: null },
          error: { message: 'anonymous_provider_disabled' },
        }),
      },
    });
    const auth = createAuth(client);
    expect(await auth.ensureAnonymousSession()).toBeNull();
  });
});

describe('createAuth.continueAsGuest', () => {
  it('returns the real anonymous user when sign-in succeeds', async () => {
    const client = fromPartial<SupabaseClient>({
      auth: {
        signInAnonymously: async () => ({
          data: {
            user: { id: '11111111-1111-1111-1111-111111111111', email: null, is_anonymous: true },
          },
          error: null,
        }),
      },
    });
    expect(await createAuth(client).continueAsGuest()).toEqual({
      id: '11111111-1111-1111-1111-111111111111',
      email: null,
      isAnonymous: true,
      createdAt: null,
    });
  });

  it('throws — does NOT fabricate a local user — when anonymous sign-ins are disabled', async () => {
    const client = fromPartial<SupabaseClient>({
      auth: {
        signInAnonymously: async () => ({
          data: { user: null },
          error: { message: 'Anonymous sign-ins are disabled' },
        }),
      },
    });
    await expect(createAuth(client).continueAsGuest()).rejects.toThrow(
      'Anonymous sign-ins are disabled',
    );
  });
});

describe('Authenticated anonymous-session gating', () => {
  it('drops a visitor with an anonymous session straight into the app, as a guest bar', async () => {
    const auth = fakeAuth({ id: 'anon-1', email: null, isAnonymous: true });
    render(<Authenticated db={emptyDb()} auth={auth} />);
    await waitFor(() => expect(screen.getByTestId('bar-guest-actions')).toBeInTheDocument());
    expect(screen.queryByTestId('profile-chip')).not.toBeInTheDocument();
  });

  it('falls back to sign-in when no session can be established', async () => {
    const auth = fakeAuth(null);
    render(<Authenticated db={emptyDb()} auth={auth} />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument(),
    );
  });
});

describe('Auth bootstrap resilience', () => {
  const anon: AuthUser = { id: 'anon-1', email: null, isAnonymous: true };

  it('renders an honest message with Retry when the bootstrap throws, and retries', async () => {
    const auth = fakeAuth(anon);
    auth.ensureAnonymousSession = vi
      .fn<() => Promise<AuthUser | null>>()
      .mockRejectedValueOnce(new Error('lock timeout'))
      .mockResolvedValue(anon);
    render(<Authenticated db={emptyDb()} auth={auth} />);

    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByTestId('auth-bootstrap-error')).toBeInTheDocument();

    fireEvent.click(retry);
    // The recovered session is anonymous: the guest bar renders, not a chip.
    await waitFor(() => expect(screen.getByTestId('bar-guest-actions')).toBeInTheDocument());
    expect(auth.ensureAnonymousSession).toHaveBeenCalledTimes(2);
  });

  it('escapes a hung bootstrap via timeout instead of an indefinite spinner', async () => {
    const auth = fakeAuth(null);
    auth.ensureAnonymousSession = vi.fn(() => new Promise<AuthUser | null>(() => {}));
    render(<Authenticated db={emptyDb()} auth={auth} bootstrapTimeoutMs={40} />);

    await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByTestId('auth-bootstrap-error')).toBeInTheDocument();
  });

  it('holds the loading screen through the initial null auth event while the mint is in flight', async () => {
    // Supabase says "nobody" first, while the guest account is still being made.
    let emit: (u: AuthUser | null) => void = () => {};
    let resolveMint: (u: AuthUser | null) => void = () => {};
    const auth = fakeAuth(anon);
    auth.onChange = vi.fn((cb) => {
      emit = cb;
      return () => {};
    });
    auth.ensureAnonymousSession = vi.fn(
      () =>
        new Promise<AuthUser | null>((r) => {
          resolveMint = r;
        }),
    );
    render(<Authenticated db={emptyDb()} auth={auth} />);
    act(() => emit(null));
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    resolveMint(anon);
    await waitFor(() => expect(screen.getByTestId('bar-guest-actions')).toBeInTheDocument());
  });

  it('banners the sign-in fallback when guest sign-in fails, but not a deliberate prompt', async () => {
    const failed = fakeAuth(null);
    const { unmount } = render(<Authenticated db={emptyDb()} auth={failed} />);
    await screen.findByRole('button', { name: 'Sign in' });
    expect(screen.getByTestId('guest-unavailable-banner')).toBeInTheDocument();
    unmount();

    let emit: (u: AuthUser | null) => void = () => {};
    const deliberate = fakeAuth(anon);
    deliberate.onChange = vi.fn((cb) => {
      emit = cb;
      return () => {};
    });
    render(<Authenticated db={emptyDb()} auth={deliberate} />);
    await waitFor(() => expect(screen.getByTestId('bar-guest-actions')).toBeInTheDocument());
    emit(null);
    await screen.findByRole('button', { name: 'Sign in' });
    expect(screen.queryByTestId('guest-unavailable-banner')).not.toBeInTheDocument();
  });
});

// These need a real Supabase project, so they're skipped without one.
const anonCreds = maybeSupabaseCreds('anon');
const liveConfigured = Boolean(anonCreds);

describe.skipIf(!liveConfigured)('Anonymous auth + persistence (live Supabase)', () => {
  it('persists a rating under an anon session and reads it back after a simulated reload', async () => {
    const first = createSupabaseClient(anonCreds!.url, anonCreds!.key);
    const { data, error } = await first.auth.signInAnonymously();
    // Anonymous sign-ins are enabled on the project, so this acceptance must genuinely run.
    expect(error).toBeNull();
    const userId = data.user!.id;
    const session = data.session!;

    const upsert = await first
      .from('user_ratings')
      .upsert({ user_id: userId, rating: 1542, deviation: 180, volatility: 0.055 })
      .select()
      .single();
    expect(upsert.error).toBeNull();
    expect(upsert.data!.rating).toBe(1542);

    const reloaded = createSupabaseClient(anonCreds!.url, anonCreds!.key);
    const restored = await reloaded.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
    expect(restored.error).toBeNull();
    expect(restored.data.user!.id).toBe(userId);

    const read = await reloaded
      .from('user_ratings')
      .select('rating')
      .eq('user_id', userId)
      .maybeSingle();
    expect(read.data!.rating).toBe(1542);

    const serviceCreds = maybeSupabaseCreds('service');
    if (serviceCreds) {
      const admin = createSupabaseClient(serviceCreds.url, serviceCreds.key);
      await admin.from('user_ratings').delete().eq('user_id', userId);
      await admin.auth.admin.deleteUser(userId);
    }
    await first.auth.signOut();
  });
});
