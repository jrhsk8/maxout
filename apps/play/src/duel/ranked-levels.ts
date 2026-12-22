/**
 * Which levels you can start ranked on. Strong players can't start low, so they can't farm
 * beginner bots.
 */

import type { DuelRating } from '@trainer/data';

export const RANKED_START_LEVELS: readonly number[] = [0, 3, 6, 9, 12, 15, 18, 19];

/** New accounts can start anywhere for their first games. */
export const LOCK_AFTER_GAMES = 10;

export const LOW_START_LOCKS: readonly { levels: readonly number[]; fromRating: number }[] = [
  { levels: [0, 3], fromRating: 800 },
  { levels: [6, 9], fromRating: 1200 },
];

export function lockedRankedLevels(rating: DuelRating | null): Map<number, number> {
  const locked = new Map<number, number>();
  if (!rating || rating.games < LOCK_AFTER_GAMES) return locked;
  for (const lock of LOW_START_LOCKS) {
    if (rating.rating >= lock.fromRating) {
      for (const level of lock.levels) locked.set(level, lock.fromRating);
    }
  }
  return locked;
}
