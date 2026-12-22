/** Loads a player's avatar and flag. */

import { type Dispatch, type SetStateAction, useEffect, useState } from 'react';

import type { DataAccess, PlayerProfile } from '@trainer/data';

import { runAlive } from '../hooks/alive-load.js';

export type PlayerProfileDb = Pick<DataAccess, 'getPlayerProfile'>;

export interface PlayerProfileState {
  profile: PlayerProfile | null;
  setProfile: Dispatch<SetStateAction<PlayerProfile | null>>;
}

/** Loads `userId`'s identity row; null-safe when `userId` is null. */
export function usePlayerProfile(db: PlayerProfileDb, userId: string | null): PlayerProfileState {
  const [profile, setProfile] = useState<PlayerProfile | null>(null);

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      return;
    }
    return runAlive(async (isAlive) => {
      try {
        const p = await db.getPlayerProfile(userId);
        if (isAlive()) setProfile(p);
      } catch {
        // Read failed: leave the existing profile in place.
      }
    });
  }, [db, userId]);

  return { profile, setProfile };
}
