/** Holds the username from sign-up until the account is confirmed and can claim it. */

const PENDING_USERNAME_KEY = 'maxout.pendingUsername';

export function rememberPendingUsername(name: string): void {
  try {
    localStorage.setItem(PENDING_USERNAME_KEY, name);
  } catch {
    // If the browser won't save it, we ask for the username again.
  }
}

/** Forgets it after reading, so a reload doesn't try an old name. */
export function consumePendingUsername(): string | null {
  try {
    const value = localStorage.getItem(PENDING_USERNAME_KEY);
    localStorage.removeItem(PENDING_USERNAME_KEY);
    return value;
  } catch {
    return null;
  }
}
