/**
 * Works out what happened when Google or Discord sends someone back. Supabase puts the error in
 * the address.
 */

import { accountCopy } from '../copy/account.js';
import type { OAuthProvider } from './auth.js';

const PENDING_LINK_KEY = 'pending-oauth-link';

export type AuthRedirectOutcome =
  /** They already have an account, so sign in to it. */
  | { kind: 'retry-sign-in'; provider: OAuthProvider }
  /** Any other failure: show this message once. */
  | { kind: 'error'; message: string };

const FRIENDLY: Record<string, string> = {
  identity_already_exists: accountCopy.identityAlreadyExists,
};

export function rememberPendingLink(provider: OAuthProvider): void {
  try {
    sessionStorage.setItem(PENDING_LINK_KEY, provider);
  } catch {
    // If the browser won't save it, they see the error instead.
  }
}

function consumePendingLink(): OAuthProvider | null {
  try {
    const value = sessionStorage.getItem(PENDING_LINK_KEY);
    sessionStorage.removeItem(PENDING_LINK_KEY);
    return value === 'google' || value === 'discord' ? value : null;
  } catch {
    return null;
  }
}

/** Takes it out of the address too, so a reload doesn't show it again. */
export function consumeAuthRedirect(): AuthRedirectOutcome | null {
  if (typeof window === 'undefined') return null;
  const pendingLink = consumePendingLink();
  const query = new URLSearchParams(window.location.search);
  // Supabase puts the error in both places.
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const source = query.has('error') ? query : hash.has('error') ? hash : null;
  if (!source) return null;

  const code = source.get('error_code');
  const description = source.get('error_description');

  for (const key of ['error', 'error_code', 'error_description']) query.delete(key);
  const search = query.toString();
  window.history.replaceState(null, '', window.location.pathname + (search ? `?${search}` : ''));

  // That Google or Discord login already has an account here.
  if (code === 'identity_already_exists' && pendingLink) {
    return { kind: 'retry-sign-in', provider: pendingLink };
  }

  const message = (code && FRIENDLY[code]) || description || accountCopy.redirectErrorFallback;
  return { kind: 'error', message };
}
