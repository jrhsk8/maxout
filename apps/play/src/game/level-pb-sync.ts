/** Adds bests saved in this browser to your account. */

import { loadPbs, type StorageLike } from './solo-pbs.js';

export interface LevelPbSyncDb {
  upsertLevelPbClaim(
    userId: string,
    claim: { startLevel: number; score: number; lines: number; seed: string | null },
  ): Promise<void>;
}

/** Pushes every locally-recorded per-level PB through the server claim. */
export async function mergeLocalLevelPbs(
  db: LevelPbSyncDb,
  storage: StorageLike,
  userId: string,
): Promise<void> {
  const pbs = loadPbs(storage);
  for (const [level, pb] of Object.entries(pbs)) {
    await db.upsertLevelPbClaim(userId, {
      startLevel: Number(level),
      score: pb.score,
      lines: pb.lines,
      seed: pb.seed,
    });
  }
}
