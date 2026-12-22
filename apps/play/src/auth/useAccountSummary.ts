/** Loads the puzzle numbers in the top bar. */

import { useCallback, useEffect, useState } from 'react';

import type { DataAccess } from '@trainer/data';
import { PUZZLE_RATING_CENTER } from '@trainer/rating';

export type AccountSummaryDb = Pick<DataAccess, 'getPlayerPuzzleSummary'>;

export interface UseAccountSummaryResult {
  solvedCount: number;
  rating: number;
  /** Re-reads the aggregate (e.g. after a new puzzle is loaded). */
  refresh: () => Promise<void>;
}

/** Shows the middle rating until they've done a puzzle. */
export function useAccountSummary(db: AccountSummaryDb, userId: string): UseAccountSummaryResult {
  const [solvedCount, setSolvedCount] = useState(0);
  const [rating, setRating] = useState<number>(PUZZLE_RATING_CENTER);

  const refresh = useCallback(async () => {
    try {
      const summary = await db.getPlayerPuzzleSummary(userId);
      setSolvedCount(summary.solvedCount);
      setRating(summary.rating ?? PUZZLE_RATING_CENTER);
    } catch {
      // A read failure (e.g. transient) leaves the last-known values in place.
    }
  }, [db, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { solvedCount, rating, refresh };
}
