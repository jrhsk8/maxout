/**
 * runAlive: the ceremony behind every best-effort parallel load hook (prefs, player profile,
 * profile data, foreign profile, profile summary, bot corpus).
 */

/** Returns a function that cancels it. */
export function runAlive(task: (isAlive: () => boolean) => Promise<void>): () => void {
  let alive = true;
  void task(() => alive).catch(() => {});
  return () => {
    alive = false;
  };
}
