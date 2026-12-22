// @vitest-environment jsdom
/** Checks resetting a password with the code from the email. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Authenticated } from '../App.js';
import { accountCopy } from '../copy/account.js';
import { pathToRoute, routeToPath } from '../nav/route.js';
import { createFakeDataAccess } from '../test/fake-data-access.js';
import { type AuthApi, type AuthUser } from './index.js';
import { clearPendingResetEmail, rememberPendingResetEmail } from './pending-reset.js';
import { ResetPassword } from './ResetPassword.js';
import { SignIn } from './SignIn.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => {
  cleanup();
  clearPendingResetEmail();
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

describe('The forgot-password door', () => {
  it('emails a reset code for the typed address and hands off to /reset', async () => {
    const auth = fakeAuth();
    const onResetSent = vi.fn();
    render(<SignIn auth={auth} link initialHaveAccount onResetSent={onResetSent} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }));
    await waitFor(() => expect(onResetSent).toHaveBeenCalled());
    expect(auth.resetPassword).toHaveBeenCalledWith('me@example.com');
  });

  it('shows the check-your-email notice when no caller can navigate (the fallback screen)', async () => {
    const auth = fakeAuth();
    render(<SignIn auth={auth} link initialHaveAccount />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }));
    await waitFor(() =>
      expect(screen.getByText('Check your email for a reset code.')).toBeInTheDocument(),
    );
  });

  it('asks for the email first instead of sending nothing', async () => {
    const auth = fakeAuth();
    render(<SignIn auth={auth} link initialHaveAccount />);
    fireEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }));
    await waitFor(() =>
      expect(screen.getByText('Enter your email above, then try again.')).toBeInTheDocument(),
    );
    expect(auth.resetPassword).not.toHaveBeenCalled();
  });

  it('never shows on a sign-up shape: a sign-up has no password to have forgotten', () => {
    render(<SignIn auth={fakeAuth()} link />);
    expect(screen.queryByRole('button', { name: 'Forgot your password?' })).not.toBeInTheDocument();
  });
});

describe('The /reset page', () => {
  const recovered: AuthUser = { id: 'u1', email: 'me@example.com', isAnonymous: false };
  const anonymous: AuthUser = { id: 'a1', email: null, isAnonymous: true };

  it('turns the stashed email plus the typed code into a recovery session', async () => {
    const auth = fakeAuth();
    rememberPendingResetEmail('me@example.com');
    render(<ResetPassword auth={auth} user={anonymous} />);
    expect(screen.getByLabelText('Email')).toHaveValue('me@example.com');
    fireEvent.change(screen.getByLabelText('Reset code'), { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(auth.verifyResetCode).toHaveBeenCalledWith('me@example.com', '12345678'),
    );
  });

  it('asks for the email too when the player arrives without the stash', async () => {
    const auth = fakeAuth();
    render(<ResetPassword auth={auth} user={anonymous} />);
    expect(screen.getByLabelText('Email')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    fireEvent.change(screen.getByLabelText('Reset code'), { target: { value: '87654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(auth.verifyResetCode).toHaveBeenCalledWith('me@example.com', '87654321'),
    );
  });

  it('surfaces a wrong or expired code instead of pretending it worked', async () => {
    const auth = fakeAuth();
    auth.verifyResetCode = vi.fn(async () => {
      throw new Error('Token has expired or is invalid');
    });
    render(<ResetPassword auth={auth} user={anonymous} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    fireEvent.change(screen.getByLabelText('Reset code'), { target: { value: '00000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });

  it('sends a new code to the typed email from the page itself', async () => {
    const auth = fakeAuth();
    render(<ResetPassword auth={auth} user={anonymous} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await waitFor(() => expect(screen.getByText(accountCopy.resetResent)).toBeInTheDocument());
    expect(auth.resetPassword).toHaveBeenCalledWith('me@example.com');
  });

  it('asks for the email before sending a new code to nobody', async () => {
    const auth = fakeAuth();
    render(<ResetPassword auth={auth} user={anonymous} />);
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await waitFor(() =>
      expect(screen.getByText('Enter your email above, then try again.')).toBeInTheDocument(),
    );
    expect(auth.resetPassword).not.toHaveBeenCalled();
  });

  it('shows the code form to a visitor with no session at all', () => {
    render(<ResetPassword auth={fakeAuth()} user={null} />);
    expect(screen.getByLabelText('Reset code')).toBeInTheDocument();
  });

  it('tells a signed-in player no code is needed, since the email says to enter one', () => {
    render(<ResetPassword auth={fakeAuth()} user={recovered} />);
    expect(screen.getByText(accountCopy.resetSignedInIntro)).toBeInTheDocument();
  });

  it('lets a recovery session set a new password', async () => {
    const auth = fakeAuth();
    render(<ResetPassword auth={auth} user={recovered} />);
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'brand-new-pass' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    await waitFor(() => expect(screen.getByText(accountCopy.resetDone)).toBeInTheDocument());
    expect(auth.updatePassword).toHaveBeenCalledWith('brand-new-pass');
  });

  it('surfaces a failed update instead of pretending it worked', async () => {
    const auth = fakeAuth();
    auth.updatePassword = vi.fn(async () => {
      throw new Error('Password should be at least 6 characters.');
    });
    render(<ResetPassword auth={auth} user={recovered} />);
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });
});

function emptyDb() {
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

describe('The signed-out screen reaches the code form', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('moves to the code form after the forgot door sends the code', async () => {
    const auth = fakeAuth();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<Authenticated db={emptyDb() as any} auth={auth} />);
    await screen.findByRole('button', { name: 'Sign in' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }));
    await screen.findByLabelText('Reset code');
    expect(screen.getByLabelText('Email')).toHaveValue('me@example.com');
    expect(window.location.pathname).toBe('/reset');
  });

  it('serves the code form at /reset with no session, the emailed instructions made true', async () => {
    window.history.replaceState(null, '', '/reset');
    const auth = fakeAuth();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<Authenticated db={emptyDb() as any} auth={auth} />);
    await screen.findByLabelText('Reset code');
  });

  it('walks the whole reset: code form, recovery session, new password', async () => {
    window.history.replaceState(null, '', '/reset');
    let emit: (u: AuthUser | null) => void = () => {};
    const auth = fakeAuth();
    auth.onChange = vi.fn((cb) => {
      emit = cb;
      return () => {};
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<Authenticated db={emptyDb() as any} auth={auth} />);
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'me@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Reset code'), { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(auth.verifyResetCode).toHaveBeenCalledWith('me@example.com', '12345678'),
    );
    act(() => emit({ id: 'u1', email: 'me@example.com', isAnonymous: false }));
    fireEvent.change(await screen.findByLabelText('New password'), {
      target: { value: 'brand-new-pass' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    await screen.findByText(accountCopy.resetDone);
    expect(auth.updatePassword).toHaveBeenCalledWith('brand-new-pass');
  });
});

describe('A failed send shows words, not curly braces', () => {
  const anonymous: AuthUser = { id: 'a1', email: null, isAnonymous: true };

  it('the forgot door falls back to plain words when the server message is "{}"', async () => {
    const auth = fakeAuth();
    auth.resetPassword = vi.fn(async () => {
      throw new Error('{}');
    });
    render(<SignIn auth={auth} link initialHaveAccount />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(accountCopy.resetSendFailed),
    );
  });

  it('Send a new code falls back the same way on an empty message', async () => {
    const auth = fakeAuth();
    auth.resetPassword = vi.fn(async () => {
      throw new Error('');
    });
    render(<ResetPassword auth={auth} user={anonymous} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(accountCopy.resetSendFailed),
    );
  });

  it('a real server sentence still shows through untouched', async () => {
    const auth = fakeAuth();
    auth.resetPassword = vi.fn(async () => {
      throw new Error('For security purposes, you can only request this after 60 seconds.');
    });
    render(<ResetPassword auth={auth} user={anonymous} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'For security purposes, you can only request this after 60 seconds.',
      ),
    );
  });
});

describe('The /reset address', () => {
  it('round-trips through the URL codec', () => {
    const route = pathToRoute('/reset');
    expect(route.kind === 'place' && route.view === 'reset').toBe(true);
    expect(routeToPath(route)).toBe('/reset');
  });
});
