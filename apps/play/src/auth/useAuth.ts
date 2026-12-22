/**
 * Tracks who's signed in. Everyone gets a guest session on their first visit, so their games save.
 */

import { useCallback, useEffect, useState } from 'react';

import type { AuthApi, AuthUser } from './auth.js';

/** After this long, offer to try again. */
export const BOOTSTRAP_TIMEOUT_MS = 10_000;

export type AuthState =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'signed-out'; guestUnavailable: boolean }
  | { status: 'signed-in'; user: AuthUser };

const LOADING: AuthState = { status: 'loading' };

function toAuthState(user: AuthUser | null): AuthState {
  return user ? { status: 'signed-in', user } : { status: 'signed-out', guestUnavailable: false };
}

export function useAuth(auth: AuthApi, bootstrapTimeoutMs = BOOTSTRAP_TIMEOUT_MS): AuthState {
  const [state, setState] = useState<AuthState>(LOADING);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setState(LOADING);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    // It says "nobody" once at the start before it has really looked.
    let settled = false;
    // A saved login can show up first, so don't replace it.
    const unlessSignedIn = (next: AuthState) =>
      setState((s) => (s.status === 'signed-in' ? s : next));
    const timer = setTimeout(() => {
      if (!active) return;
      settled = true;
      unlessSignedIn({ status: 'error', retry });
    }, bootstrapTimeoutMs);
    auth
      .ensureAnonymousSession()
      .then((u) => {
        if (!active) return;
        settled = true;
        clearTimeout(timer);
        if (u) setState({ status: 'signed-in', user: u });
        else unlessSignedIn({ status: 'signed-out', guestUnavailable: true });
      })
      .catch(() => {
        if (!active) return;
        settled = true;
        clearTimeout(timer);
        unlessSignedIn({ status: 'error', retry });
      });
    const unsubscribe = auth.onChange((u) => {
      if (!active) return;
      // That's the "nobody" from the start, while we're still making them a guest account.
      if (!u && !settled) return;
      setState(toAuthState(u));
    });
    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [auth, attempt, bootstrapTimeoutMs, retry]);

  return state;
}
