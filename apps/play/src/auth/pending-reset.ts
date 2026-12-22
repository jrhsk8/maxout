/** Remembers which email a reset code went to, so the player doesn't type it twice. */

const PENDING_RESET_KEY = 'pending-reset-email';

export function rememberPendingResetEmail(email: string): void {
  try {
    sessionStorage.setItem(PENDING_RESET_KEY, email);
  } catch {
    // If the browser won't save it, they type their email again.
  }
}

export function readPendingResetEmail(): string | null {
  try {
    return sessionStorage.getItem(PENDING_RESET_KEY);
  } catch {
    return null;
  }
}

/** Forget the stashed email once the code has done its job. */
export function clearPendingResetEmail(): void {
  try {
    sessionStorage.removeItem(PENDING_RESET_KEY);
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}
