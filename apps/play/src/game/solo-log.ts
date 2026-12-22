/** Saves finished solo games. */

import type { LevelPb, NewSoloGame, PalSoloSummary, SoloGameRecord } from '@trainer/data';

import type { LevelPbSyncDb } from './level-pb-sync.js';
import { loadPbs, type StorageLike } from './solo-pbs.js';

export interface SoloLogDb {
  insertSoloGame(game: NewSoloGame): Promise<SoloGameRecord>;
}

export interface SoloDb extends SoloLogDb, LevelPbSyncDb {
  getPersonalBest(userId: string): Promise<number | null>;
  getPlayerLevelPbs(userId: string): Promise<LevelPb[]>;
  /** The PAL track's own server-side bests. */
  getPalSummary(userId: string): Promise<PalSoloSummary>;
  getPalLevelBests(userId: string): Promise<LevelPb[]>;
}

/** Marks a browser whose local PBs are already uploaded (per user). */
const MIGRATED_KEY = 'solo-pbs-migrated';

/** Only once for each browser and account. */
export async function migrateLocalPbs(
  db: SoloLogDb,
  storage: StorageLike,
  userId: string,
): Promise<number> {
  const migrated = storage.getItem(MIGRATED_KEY);
  if (migrated && migrated.split(',').includes(userId)) return 0;
  const pbs = loadPbs(storage);
  const entries = Object.entries(pbs);
  for (const [level, pb] of entries) {
    await db.insertSoloGame({
      userId,
      startLevel: Number(level),
      score: pb.score,
      lines: pb.lines,
      // We never saved the level they reached, so use the one they started on.
      level: Number(level),
      seed: pb.seed,
      backfilled: true,
    });
  }
  try {
    storage.setItem(MIGRATED_KEY, migrated ? `${migrated},${userId}` : userId);
  } catch {
    // If it can't be saved, they upload again next time, which is fine.
  }
  return entries.length;
}

/** Logs one live finished solo game; failures are the caller's to swallow. */
export async function logSoloGame(
  db: SoloLogDb,
  userId: string,
  game: Omit<NewSoloGame, 'userId' | 'backfilled'>,
): Promise<void> {
  await db.insertSoloGame({ ...game, userId });
}
