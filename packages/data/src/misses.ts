/** Puzzles you've tried and never solved. */

export interface MissAttempt {
  puzzleId: string;
  solved: boolean;
}

export function dueMisses(misses: readonly string[], recentWindow: readonly string[]): string[] {
  const recent = new Set(recentWindow);
  return misses.filter((id) => !recent.has(id));
}

/** About 1 puzzle in 10 is one they got wrong before. */
export const MISS_INJECT_RATE = 0.1;

export function shouldInjectMiss(random: number, dueCount: number): boolean {
  return dueCount > 0 && random < MISS_INJECT_RATE;
}
