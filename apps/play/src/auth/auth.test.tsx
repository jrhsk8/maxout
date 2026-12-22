// @vitest-environment jsdom
/** Checks signing in, signing up, and keeping your games when a guest signs up. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fromPartial } from '@total-typescript/shoehorn';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { UsernameTakenError } from '@trainer/data';

import { accountCopy } from '../copy/account.js';
import { createFakeDataAccess } from '../test/fake-data-access.js';
import { Account } from './Account.js';
import { type AuthApi, type AuthUser, createAuth } from './auth.js';
import { SignIn } from './SignIn.js';
import { useAuth } from './useAuth.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function fakeAuth(overrides: Partial<AuthApi> = {}): AuthApi {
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
    ...overrides,
  };
}

describe('createAuth OAuth redirect', () => {
  it('redirects OAuth back to the exact path the player was on', async () => {
    window.history.pushState({}, '', '/ranked?x=1#frag');
    const signInWithOAuth = vi.fn(async () => ({ error: null }));
    const client = fromPartial<SupabaseClient>({ auth: { signInWithOAuth } });
    await createAuth(client).signInWithProvider('discord');
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'discord',
      options: { redirectTo: window.location.origin + '/ranked' },
    });
  });

  it('sends the signup confirmation email back to the current path', async () => {
    window.history.pushState({}, '', '/profile');
    const signUp = vi.fn(async () => ({ error: null }));
    const client = fromPartial<SupabaseClient>({ auth: { signUp } });
    await createAuth(client).signUpWithEmail('me@example.com', 'secret123');
    expect(signUp).toHaveBeenCalledWith({
      email: 'me@example.com',
      password: 'secret123',
      options: { emailRedirectTo: window.location.origin + '/profile' },
    });
  });
});

describe('createAuth in-place linking', () => {
  it('links an OAuth identity to the current session (preserving the UID), returning to the current path', async () => {
    window.history.pushState({}, '', '/puzzles/drill');
    const linkIdentity = vi.fn(async () => ({ error: null }));
    const client = fromPartial<SupabaseClient>({ auth: { linkIdentity } });
    await createAuth(client).linkWithProvider('google');
    expect(linkIdentity).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/puzzles/drill' },
    });
    expect(sessionStorage.getItem('pending-oauth-link')).toBe('google');
    sessionStorage.clear();
  });

  it('links an email by updating the current user in place (not a fresh sign-up)', async () => {
    // Probed against prod GoTrue 2026-07-22.
    const updateUser = vi.fn(async () => ({
      data: { user: { email: '', new_email: 'me@example.com', is_anonymous: true } },
      error: null,
    }));
    const client = fromPartial<SupabaseClient>({ auth: { updateUser } });
    window.history.pushState({}, '', '/profile');
    const pending = await createAuth(client).linkEmail('me@example.com', 'secret123');
    expect(updateUser).toHaveBeenCalledWith(
      { email: 'me@example.com', password: 'secret123' },
      { emailRedirectTo: window.location.origin + '/profile' },
    );
    expect(pending).toEqual({ pendingConfirmation: true });

    const confirmedClient = fromPartial<SupabaseClient>({
      auth: {
        updateUser: vi.fn(async () => ({
          data: { user: { email: 'me@example.com', is_anonymous: false } },
          error: null,
        })),
      },
    });
    expect(await createAuth(confirmedClient).linkEmail('me@example.com', 'secret123')).toEqual({
      pendingConfirmation: false,
    });
  });
});

describe('SignIn', () => {
  it('offers email plus Google and Discord sign-in', () => {
    render(<SignIn auth={fakeAuth()} />);
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with Discord' })).toBeInTheDocument();
  });

  it('signs in with email + password', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    render(<SignIn auth={auth} />);

    await user.type(screen.getByLabelText('Email'), 'player@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(auth.signInWithEmail).toHaveBeenCalledWith('player@example.com', 'secret123');
  });

  it('starts an OAuth flow with the chosen provider', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    render(<SignIn auth={auth} />);
    await user.click(screen.getByRole('button', { name: 'Continue with Discord' }));
    expect(auth.signInWithProvider).toHaveBeenCalledWith('discord');
  });

  it('surfaces an OAuth failure instead of swallowing it', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth({
      linkWithProvider: vi.fn(async () => {
        throw new Error('Manual linking is disabled');
      }),
    });
    render(<SignIn auth={auth} link />);
    await user.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Manual linking is disabled');
  });

  it('in link mode, OAuth and email upgrade the session in place (UID-preserving), not a fresh sign-in', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    render(<SignIn auth={auth} link />);

    await user.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(auth.linkWithProvider).toHaveBeenCalledWith('google');
    expect(auth.signInWithProvider).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Username'), 'stack-cannon');
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(auth.linkEmail).toHaveBeenCalledWith('me@example.com', 'secret123');
    expect(auth.signInWithEmail).not.toHaveBeenCalled();
  });

  it('in link mode, "Already have an account" flips to a plain sign-in for OAuth and email', async () => {
    // They have an account already and are on a new computer.
    const user = userEvent.setup();
    const auth = fakeAuth();
    render(<SignIn auth={auth} link />);

    await user.click(screen.getByRole('button', { name: 'Already have an account? Sign in' }));

    await user.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(auth.signInWithProvider).toHaveBeenCalledWith('google');
    expect(auth.linkWithProvider).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(auth.signInWithEmail).toHaveBeenCalledWith('me@example.com', 'secret123');
    expect(auth.linkEmail).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'New here? Save your progress' }));
    expect(screen.getByRole('button', { name: 'Sign up' })).toBeInTheDocument();
  });

  it('a link refused because the email already has an account points at the sign-in path', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth({
      linkEmail: vi.fn(async () => {
        throw new Error('A user with this email address has already been registered');
      }),
    });
    render(<SignIn auth={auth} link />);
    await user.type(screen.getByLabelText('Username'), 'stack-cannon');
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already have an account here/);
  });
});

describe('SignIn username box', () => {
  it('save mode shows the username box first, above email', () => {
    const { container } = render(<SignIn auth={fakeAuth()} link />);
    const labels = Array.from(container.querySelectorAll('form label')).map((l) => l.textContent);
    expect(labels[0]).toMatch(/^Username/);
    expect(labels[1]).toMatch(/^Email/);
  });

  it('blocks a badly formatted username with the format error, never reaching auth', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    render(<SignIn auth={auth} link />);
    await user.type(screen.getByLabelText('Username'), 'ab');
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(accountCopy.usernameFormatError);
    expect(auth.linkEmail).not.toHaveBeenCalled();
  });

  it('blocks a banned username with the banned error, never reaching auth', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    render(<SignIn auth={auth} link />);
    await user.type(screen.getByLabelText('Username'), 'sh1t-lord');
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(accountCopy.usernameBannedError);
    expect(auth.linkEmail).not.toHaveBeenCalled();
  });

  it('with a live claim wired, links the email first and then claims the username', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    const claimUsername = vi.fn(async (_userId: string, username: string) => ({ username }));
    const onClaimed = vi.fn();
    render(
      <SignIn
        auth={auth}
        link
        usernameClaim={{ db: { claimUsername }, userId: 'u1', onClaimed }}
      />,
    );
    await user.type(screen.getByLabelText('Username'), 'stack-cannon');
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));

    await waitFor(() => expect(onClaimed).toHaveBeenCalledWith('stack-cannon'));
    expect(claimUsername).toHaveBeenCalledWith('u1', 'stack-cannon');
    // linkEmail runs before the claim, so the linked account exists first.
    const linkOrder = (auth.linkEmail as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
    const claimOrder = claimUsername.mock.invocationCallOrder[0];
    expect(linkOrder).toBeLessThan(claimOrder);
  });

  it('a link pending email confirmation stashes the name instead of claiming (2026-07-22)', async () => {
    // They're a guest until they click the link in the email, so the database would refuse a
    // username now.
    const user = userEvent.setup();
    const auth = fakeAuth({
      linkEmail: vi.fn(async () => ({ pendingConfirmation: true })),
    });
    const claimUsername = vi.fn(async (_userId: string, username: string) => ({ username }));
    const onClaimed = vi.fn();
    render(
      <SignIn
        auth={auth}
        link
        usernameClaim={{ db: { claimUsername }, userId: 'u1', onClaimed }}
      />,
    );
    await user.type(screen.getByLabelText('Username'), 'stack-cannon');
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));

    await screen.findByText(accountCopy.linkNotice);
    expect(claimUsername).not.toHaveBeenCalled();
    expect(onClaimed).not.toHaveBeenCalled();
    expect(localStorage.getItem('maxout.pendingUsername')).toBe('stack-cannon');
    localStorage.removeItem('maxout.pendingUsername');
  });

  it('a taken username lets a resubmit retry only the claim (linkEmail called once)', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    const claimUsername = vi
      .fn()
      .mockRejectedValueOnce(new UsernameTakenError('stack-cannon'))
      .mockResolvedValueOnce({ username: 'stack-cannon2' });
    const onClaimed = vi.fn();
    render(
      <SignIn
        auth={auth}
        link
        usernameClaim={{ db: { claimUsername }, userId: 'u1', onClaimed }}
      />,
    );
    await user.type(screen.getByLabelText('Username'), 'stack-cannon');
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      accountCopy.usernameTakenError('stack-cannon'),
    );
    expect(auth.linkEmail).toHaveBeenCalledTimes(1);

    await user.clear(screen.getByLabelText('Username'));
    await user.type(screen.getByLabelText('Username'), 'stack-cannon2');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));

    await waitFor(() => expect(onClaimed).toHaveBeenCalledWith('stack-cannon2'));
    expect(claimUsername).toHaveBeenCalledTimes(2);
    expect(auth.linkEmail).toHaveBeenCalledTimes(1);
  });
});

describe('useAuth', () => {
  it('seeds from the anonymous session it establishes and updates on change', async () => {
    const user: AuthUser = { id: 'u1', email: null, isAnonymous: false };
    let emit: (u: AuthUser | null) => void = () => {};
    const auth = fakeAuth({
      ensureAnonymousSession: vi.fn(async () => user),
      onChange: vi.fn((cb) => {
        emit = cb;
        return () => {};
      }),
    });

    const { result } = renderHook(() => useAuth(auth));
    await waitFor(() => expect(result.current).toEqual({ status: 'signed-in', user }));
    expect(auth.ensureAnonymousSession).toHaveBeenCalled();

    emit(null);
    await waitFor(() =>
      expect(result.current).toEqual({ status: 'signed-out', guestUnavailable: false }),
    );
  });
});

function makeAccountDb() {
  return createFakeDataAccess({
    async getPlayerRecentSoloGames() {
      return [];
    },
    async getPlayerPuzzleSummary() {
      return { rating: 1700, solvedCount: 0 };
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

describe('Account', () => {
  it('shows the signed-in email, the rating, and lets the user sign out', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    const db = makeAccountDb();

    render(
      <Account
        db={db}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={auth}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('current-rating')).toHaveTextContent('1700'));

    await user.click(screen.getByTestId('gear-button'));
    await user.click(
      within(screen.getByTestId('gear-menu')).getByRole('button', { name: 'Sign out' }),
    );
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('a guest reaches in-place linking through the bar Sign up button, not a chip', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    render(
      <Account
        db={makeAccountDb()}
        user={{ id: 'anon1', email: null, isAnonymous: true }}
        auth={auth}
      />,
    );

    expect(screen.queryByTestId('profile-chip')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('bar-signup-button'));
    expect(await screen.findByTestId('view-signup')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/signup');

    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue with Discord' }));
    expect(auth.linkWithProvider).toHaveBeenCalledWith('discord');
    expect(auth.signInWithProvider).not.toHaveBeenCalled();
  });

  it("a signed-in player's gear never shows a guest account door", async () => {
    const user = userEvent.setup();
    render(
      <Account
        db={makeAccountDb()}
        user={{ id: 'u1', email: 'me@example.com', isAnonymous: false }}
        auth={fakeAuth()}
      />,
    );
    await user.click(screen.getByTestId('gear-button'));
    const menu = screen.getByTestId('gear-menu');
    expect(within(menu).queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Sign up' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('bar-guest-actions')).not.toBeInTheDocument();
  });
});
