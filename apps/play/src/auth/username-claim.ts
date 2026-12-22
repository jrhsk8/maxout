/** Claims a username. Shared by the sign-up form and UsernameGate. */

import {
  isBannedUsername,
  USERNAME_PATTERN,
  UsernameAlreadySetError,
  UsernameTakenError,
} from '@trainer/data';

import { accountCopy } from '../copy/account.js';

export interface ClaimUsernameDb {
  claimUsername(userId: string, username: string): Promise<{ username: string }>;
}

export function validateUsername(name: string): string | null {
  if (!USERNAME_PATTERN.test(name)) return accountCopy.usernameFormatError;
  if (isBannedUsername(name)) return accountCopy.usernameBannedError;
  return null;
}

export async function claimUsername(
  db: ClaimUsernameDb,
  userId: string,
  name: string,
): Promise<string> {
  try {
    return (await db.claimUsername(userId, name)).username;
  } catch (e) {
    if (e instanceof UsernameAlreadySetError) return e.username;
    throw e;
  }
}

/** They're offline. */
function isNetworkFailure(e: unknown): boolean {
  if (e instanceof TypeError) return true;
  return (
    e instanceof Error && /failed to fetch|networkerror|fetch failed|load failed/i.test(e.message)
  );
}

/** The player-visible message for a failed claim, one per cause. */
export function claimErrorMessage(e: unknown, name: string): string {
  if (e instanceof UsernameTakenError) return accountCopy.usernameTakenError(name);
  if (isNetworkFailure(e)) return accountCopy.usernameNetworkError;
  if (e instanceof Error) {
    if (e.name === 'PermissionDeniedError') return accountCopy.usernameSessionError;
    if (e.name === 'RateLimitedError') return accountCopy.usernameRateLimitedError;
    if (/not allowed/.test(e.message)) return accountCopy.usernameBannedError;
    if (/3-16 letters/.test(e.message)) return accountCopy.usernameFormatError;
  }
  return accountCopy.usernameUnknownError;
}
