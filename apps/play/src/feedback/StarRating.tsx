/**
 * How fun was this puzzle. You only see what others said after you vote, so it doesn't sway you.
 */

import { useCallback, useEffect, useState } from 'react';

import type { DataAccess } from '@trainer/data';

import { feedbackCopy } from '../copy/feedback.js';

export type StarDb = Pick<DataAccess, 'upsertStarRating' | 'getMyStarRating' | 'getStarStats'>;

export interface StarRatingProps {
  db: StarDb;
  userId: string;
  puzzleId: string;
}

const STARS = [1, 2, 3, 4, 5] as const;

export function StarRating({ db, userId, puzzleId }: StarRatingProps) {
  // Everyone else's rating stays hidden until they've picked theirs.
  const [myStars, setMyStars] = useState<number | null>(null);
  const [stats, setStats] = useState<{ avg: number; count: number } | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const mine = await db.getMyStarRating(userId, puzzleId);
        if (!live) return;
        if (mine != null) {
          setMyStars(mine);
          setStats(await db.getStarStats(puzzleId));
        }
      } catch {
        // If it doesn't load, it looks like they haven't rated it.
      }
    })();
    return () => {
      live = false;
    };
  }, [db, userId, puzzleId]);

  const rate = useCallback(
    async (stars: number) => {
      setMyStars(stars);
      try {
        await db.upsertStarRating(userId, puzzleId, stars);
        setStats(await db.getStarStats(puzzleId));
      } catch {
        // Leave the stars where they are. They can try again.
      }
    },
    [db, userId, puzzleId],
  );

  const filledTo = hover ?? myStars ?? 0;

  return (
    <div className="star-rating" data-testid="star-rating">
      <p className="star-rating-prompt">{feedbackCopy.starPrompt}</p>
      <div role="radiogroup" aria-label={feedbackCopy.starPrompt}>
        {STARS.map((n) => (
          <button
            key={n}
            type="button"
            className={`star ${n <= filledTo ? 'is-filled' : ''}`}
            role="radio"
            aria-checked={myStars === n}
            aria-label={feedbackCopy.starAriaLabel(n)}
            data-testid={`star-${n}`}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(null)}
            onClick={() => void rate(n)}
          >
            {n <= filledTo ? '★' : '☆'}
          </button>
        ))}
      </div>
      {/* Community average, revealed only after the player has rated. */}
      {myStars != null && stats ? (
        <p className="star-rating-community" data-testid="star-community">
          {feedbackCopy.starCommunity(stats.avg.toFixed(1), stats.count)}
        </p>
      ) : null}
    </div>
  );
}
