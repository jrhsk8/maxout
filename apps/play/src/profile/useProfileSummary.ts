/** Loads your name, rating and best score for the top bar. */

import { useEffect, useState } from 'react';

import type { DataAccess, PlayerTag } from '@trainer/data';

import { runAlive } from '../hooks/alive-load.js';

export interface ProfileSummaryDb {
  getPersonalBest: DataAccess['getPersonalBest'];
}

export interface ProfileDuelDb {
  getUsername: DataAccess['getUsername'];
  getDuelRating: DataAccess['getDuelRating'];
  getPlayerTags: DataAccess['getPlayerTags'];
}

/** What the chip shows besides the puzzle rating; nulls until loaded/absent. */
export interface ProfileSummary {
  username: string | null;
  duelRating: number | null;
  personalBest: number | null;
  /** The player's conferred identity badges; empty for an untagged player. */
  tags: PlayerTag[];
  /** True once the first load resolved: distinguishes "no username" from "still loading". */
  loaded: boolean;
}

export function useProfileSummary(
  db: ProfileSummaryDb,
  duelDb: ProfileDuelDb | undefined,
  userId: string,
  refreshKey?: unknown,
): ProfileSummary {
  const [summary, setSummary] = useState<ProfileSummary>({
    username: null,
    duelRating: null,
    personalBest: null,
    tags: [],
    loaded: false,
  });

  useEffect(
    () =>
      runAlive(async (isAlive) => {
        // One failing doesn't hide the others.
        const [pb, username, rating, tags] = await Promise.all([
          db.getPersonalBest(userId).catch(() => null),
          duelDb ? duelDb.getUsername(userId).catch(() => null) : Promise.resolve(null),
          duelDb ? duelDb.getDuelRating(userId).catch(() => null) : Promise.resolve(null),
          duelDb?.getPlayerTags?.([userId]).catch(() => null) ?? Promise.resolve(null),
        ]);
        if (!isAlive()) return;
        setSummary({
          username: username?.username ?? null,
          duelRating: rating ? Math.round(rating.rating) : null,
          personalBest: pb,
          tags: tags?.get(userId) ?? [],
          loaded: true,
        });
      }),
    [db, duelDb, userId, refreshKey],
  );

  return summary;
}
