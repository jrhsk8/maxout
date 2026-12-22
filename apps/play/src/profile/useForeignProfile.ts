/** Loads what's public about another player. */

import { useEffect, useState } from 'react';

import type { DataAccess, PlayerProfileStats, PlayerTag } from '@trainer/data';

import { runAlive } from '../hooks/alive-load.js';

export interface ForeignProfileDb {
  getPlayerProfileStats: DataAccess['getPlayerProfileStats'];
  getPlayerTags: DataAccess['getPlayerTags'];
  getDuelRating: DataAccess['getDuelRating'];
}

/** Another player's public profile data; nulls until the first load resolves. */
export interface ForeignProfile {
  stats: PlayerProfileStats | null;
  tags: PlayerTag[];
  duelRating: number | null;
  /** True once the load for the current `userId` resolved. */
  loaded: boolean;
}

const EMPTY: ForeignProfile = { stats: null, tags: [], duelRating: null, loaded: false };

/** Loads a foreign player's public profile bundle; inert when `userId` is null. */
export function useForeignProfile(
  db: ForeignProfileDb | undefined,
  userId: string | null,
): ForeignProfile {
  const [profile, setProfile] = useState<ForeignProfile>(EMPTY);

  useEffect(() => {
    if (!db || userId === null) {
      setProfile(EMPTY);
      return;
    }
    setProfile(EMPTY);
    return runAlive(async (isAlive) => {
      const [stats, tags, duel] = await Promise.all([
        db.getPlayerProfileStats(userId).catch(() => null),
        db.getPlayerTags([userId]).catch(() => null),
        db.getDuelRating(userId).catch(() => null),
      ]);
      if (!isAlive()) return;
      setProfile({
        stats,
        tags: tags?.get(userId) ?? [],
        duelRating: duel ? Math.round(duel.rating) : null,
        loaded: true,
      });
    });
  }, [db, userId]);

  return profile;
}
