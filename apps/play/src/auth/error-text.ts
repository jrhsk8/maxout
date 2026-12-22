/** Turns a login error into something a player can read. */

/** Uses the error's own words if they're a real sentence. */
export function authErrorText(e: unknown, fallback: string): string {
  if (!(e instanceof Error)) return fallback;
  const message = e.message.trim();
  return message && message !== '{}' ? message : fallback;
}
