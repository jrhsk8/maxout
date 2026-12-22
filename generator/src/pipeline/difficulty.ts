/** How many answers a puzzle accepts, and how far behind the next one is. */

import { CORRECT_SCORE_THRESHOLD } from '@trainer/core';

export { restingLineForEntry, lineClearsTetris } from '@trainer/core';

export interface Difficulty {
  acceptCount: number;
  /** 100 minus the best score strictly below the accept threshold (0..100). */
  margin: number;
}

export interface DifficultyOptions {
  /** Getting a tetris is obvious, so it's never harder than easy. */
  tetris?: boolean;
}

export const NEUTRAL_PUZZLE_SEED = 1400;

// By how many answers pass, not by how the board looks. A scary board with ten good answers is
// easy.

/** A puzzle's difficulty band, derived from its acceptable-answer count. */
export type DifficultyBand = 'very-easy' | 'easy' | 'medium' | 'hard';

export const DIFFICULTY_BANDS: readonly DifficultyBand[] = ['very-easy', 'easy', 'medium', 'hard'];

export const HARD_MAX_ACCEPTS = 2;
/** Easy = at least this many acceptable combos (3..7 is medium). */
export const EASY_MIN_ACCEPTS = 8;
/** Very-easy = the most forgiving: at least this many acceptable combos. */
export const VERY_EASY_MIN_ACCEPTS = 16;

function naturalBand(acceptCount: number): DifficultyBand {
  if (acceptCount <= HARD_MAX_ACCEPTS) return 'hard';
  if (acceptCount >= VERY_EASY_MIN_ACCEPTS) return 'very-easy';
  if (acceptCount >= EASY_MIN_ACCEPTS) return 'easy';
  return 'medium';
}

export function bandFor(acceptCount: number, opts: DifficultyOptions = {}): DifficultyBand {
  const natural = naturalBand(acceptCount);
  if (opts.tetris && (natural === 'medium' || natural === 'hard')) return 'easy';
  return natural;
}

/** `scores` is best first. */
export function difficultyFromScores(scores: readonly number[]): Difficulty {
  const acceptCount = scores.filter((s) => s >= CORRECT_SCORE_THRESHOLD).length;
  const below = scores.filter((s) => s < CORRECT_SCORE_THRESHOLD);
  const bestBelow = below.length > 0 ? Math.max(...below) : 100;
  const margin = 100 - bestBelow;
  return { acceptCount, margin };
}
