/** Text and small helpers used on more than one page. */

export const WORDMARK = 'Maxout';

/** The public code. */
export const SOURCE_URL = 'https://github.com/jrhsk8/maxout';

export const MODE_WORDS = {
  solo: 'Solo',
  ranked: 'Ranked',
  puzzles: 'Puzzles',
} as const;

/** `plural(3, 'game')` is "3 games". */
export function plural(n: number, noun: string, plural = `${noun}s`): string {
  return `${n} ${n === 1 ? noun : plural}`;
}

/** Small changes show a decimal, so they don't look like 0. */
export function formatPuzzleRatingDelta(delta: number): string {
  if (delta !== 0 && Math.abs(delta) < 0.01) return `${delta > 0 ? '+' : '-'}<0.01`;
  return `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`;
}

export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Like players write them: 850K, 1.2M. */
export function abbreviateScore(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs < 1000) return `${sign}${abs}`;
  const unit = abs >= 1_000_000 ? 1_000_000 : 1_000;
  const scaled = Math.round((abs / unit) * 10) / 10;
  if (Math.round(scaled * unit) !== abs) return `${sign}${abs}`;
  const digits = Number.isInteger(scaled) ? String(scaled) : scaled.toFixed(1);
  return `${sign}${digits}${unit === 1_000_000 ? 'M' : 'K'}`;
}

/** Used in more than one place. */

export const SIGN_IN_FAILED_RETRY = 'Sign-in failed. Please try again.';

export const START_GAME_ON_CONSOLE_PROMPT = 'Start a game on your console…';

export const DEFAULT_CAPTURE_DEVICE = 'Default camera / capture card';

export const BINDABLE_CONTROLS_HINT = 'You can change the controls in Settings';

export const LOADING_ENGINE_LABEL = 'Loading the engine… (about 6MB, only the first time)';
