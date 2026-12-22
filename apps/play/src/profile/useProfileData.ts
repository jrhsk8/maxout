/** Loads the games and puzzles behind your profile. */

import { useEffect, useState } from 'react';

import type {
  AttemptHistoryEntry,
  DataAccess,
  DuelMatchRecord,
  PlayerRecentAttempt,
  PlayerRecentSoloGame,
  PuzzleRankPercentile,
  SoloGameRecord,
} from '@trainer/data';

import { runAlive } from '../hooks/alive-load.js';

export interface ProfileDataDb {
  getUserAttemptHistory: DataAccess['getUserAttemptHistory'];
  getUserSoloGames: DataAccess['getUserSoloGames'];
  getPuzzleRankPercentile: DataAccess['getPuzzleRankPercentile'];
  getPlayerRecentAttempts: DataAccess['getPlayerRecentAttempts'];
  getPlayerRecentSoloGames: DataAccess['getPlayerRecentSoloGames'];
}

export interface ProfileDuelDataDb {
  getUserDuelMatches: DataAccess['getUserDuelMatches'];
}

export interface ProfileData {
  attempts: AttemptHistoryEntry[];
  solo: SoloGameRecord[];
  duels: DuelMatchRecord[];
  rank: PuzzleRankPercentile | null;
  /** A foreign profile's public recent-attempt events (empty on the own profile). */
  publicAttempts: PlayerRecentAttempt[];
  /** A foreign profile's public recent solo games (empty on the own profile). */
  publicSolo: PlayerRecentSoloGame[];
  /** True once the first load resolved (distinguishes empty from loading). */
  loaded: boolean;
}

export function useProfileData(
  db: ProfileDataDb | undefined,
  duelDb: ProfileDuelDataDb | undefined,
  userId: string,
  refreshKey?: unknown,
  skipOwnRow = false,
): ProfileData {
  const [data, setData] = useState<ProfileData>({
    attempts: [],
    solo: [],
    duels: [],
    rank: null,
    publicAttempts: [],
    publicSolo: [],
    loaded: false,
  });

  useEffect(() => {
    const ownRow = db && !skipOwnRow;
    const publicRecent = db && skipOwnRow;
    return runAlive(async (isAlive) => {
      const [attempts, solo, duels, rank, publicAttempts, publicSolo] = await Promise.all([
        ownRow ? db.getUserAttemptHistory(userId).catch(() => []) : Promise.resolve([]),
        ownRow ? db.getUserSoloGames(userId).catch(() => []) : Promise.resolve([]),
        duelDb ? duelDb.getUserDuelMatches(userId).catch(() => []) : Promise.resolve([]),
        ownRow ? db.getPuzzleRankPercentile().catch(() => null) : Promise.resolve(null),
        publicRecent ? db.getPlayerRecentAttempts(userId).catch(() => []) : Promise.resolve([]),
        publicRecent ? db.getPlayerRecentSoloGames(userId).catch(() => []) : Promise.resolve([]),
      ]);
      if (!isAlive()) return;
      setData({ attempts, solo, duels, rank, publicAttempts, publicSolo, loaded: true });
    });
  }, [db, duelDb, userId, refreshKey, skipOwnRow]);

  return data;
}
