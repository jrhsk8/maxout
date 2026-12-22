/** Text for loading and for when the site can't start. */

import { SIGN_IN_FAILED_RETRY } from './shared.js';

export const appCopy = {
  // --- Auth error banner ---
  dismissButton: 'Dismiss',
  signInRetryFailed: SIGN_IN_FAILED_RETRY,

  // --- No database set up ---
  noDatabasePlay: 'Play the game',
  noDatabaseRest:
    "There's no database set up, so nothing else works yet. See docs/self-hosting.md.",

  // --- Auth bootstrap states ---
  loading: 'Loading…',
  bootstrapErrorBody:
    "Can't reach the server. It could be your connection, or the site could be down for a bit.",
  retryButton: 'Retry',
  guestUnavailableBanner:
    'Couldn\'t start a guest account. Sign in below, or press "Continue as guest" to try again.',
} as const;
