/** Loads what a player's calling card shows. */

import { useEffect, useState } from 'react';

import type { CardAccentKey, CardStatKey, DataAccess, PlayerTag } from '@trainer/data';

import type { CardStats } from '../identity/calling-card.js';

export type CallingCardDb = Pick<
  DataAccess,
  | 'getPlayerProfileStats'
  | 'getPlayerDuelRecord'
  | 'getPlayerTags'
  | 'getPlayerProfiles'
  | 'getDuelRating'
>;

export interface CallingCardData {
  country: string | null;
  tags: PlayerTag[];
  isPro: boolean;
  stats: CardStats;
  slots: readonly (CardStatKey | null)[] | null;
  accent: CardAccentKey | null;
}

export function useCallingCardData(
  db: CallingCardDb,
  userId: string | null,
): CallingCardData | null {
  const [data, setData] = useState<CallingCardData | null>(null);
  useEffect(() => {
    if (!userId) {
      setData(null);
      return;
    }
    let alive = true;
    void (async () => {
      const [stats, record, tagsMap, profiles, duelRating] = await Promise.all([
        db.getPlayerProfileStats(userId).catch(() => null),
        db.getPlayerDuelRecord(userId).catch(() => ({ wins: 0, losses: 0, pending: 0 })),
        db.getPlayerTags([userId]).catch(() => new Map<string, PlayerTag[]>()),
        db.getPlayerProfiles([userId]).catch(() => new Map()),
        db.getDuelRating(userId).catch(() => null),
      ]);
      if (!alive) return;
      if (!stats) {
        setData(null);
        return;
      }
      const profile = profiles.get(userId) ?? null;
      const tags = tagsMap.get(userId) ?? [];
      const cardStats: CardStats = {
        solo: {
          reachedLevel: stats.solo.reachedLevel,
          maxouts: stats.solo.maxouts,
          rollovers: stats.solo.rollovers,
          best: stats.solo.best,
          games: stats.solo.games,
          lines: stats.solo.lines,
          startLevel: stats.solo.startLevel,
        },
        ranked: {
          rating: duelRating ? Math.round(duelRating.rating) : null,
          wins: record.wins,
          losses: record.losses,
          games: record.wins + record.losses,
        },
        puzzles: {
          rating: stats.puzzleRating,
          solved: stats.solved,
          rank: stats.rank,
          ratedCount: stats.ratedCount,
        },
      };
      setData({
        country: profile?.country ?? null,
        tags,
        isPro: tags.includes('paid'),
        stats: cardStats,
        slots: profile?.cardSlots ?? null,
        accent: profile?.cardAccent ?? null,
      });
    })();
    return () => {
      alive = false;
    };
  }, [db, userId]);
  return data;
}
