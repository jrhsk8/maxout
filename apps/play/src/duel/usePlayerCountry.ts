/** Loads a player's flag and card color. */

import { useEffect, useState } from 'react';

import type { CardAccentKey } from '@trainer/data';

import { accentToken, resolveAccent } from '../identity/calling-card.js';
import type { DuelDb } from './duel-session.js';

export type PlayerCountryDb = Pick<DuelDb, 'getPlayerProfiles'>;

export interface PlayerNameplate {
  country: string | null;
  accent: CardAccentKey | null;
}

export function usePlayerNameplate(db: PlayerCountryDb, userId: string | null): PlayerNameplate {
  const [nameplate, setNameplate] = useState<PlayerNameplate>({ country: null, accent: null });
  useEffect(() => {
    if (!userId) {
      setNameplate({ country: null, accent: null });
      return;
    }
    let alive = true;
    void db.getPlayerProfiles([userId]).then(
      (m) => {
        if (!alive) return;
        const p = m.get(userId);
        setNameplate({ country: p?.country ?? null, accent: p?.cardAccent ?? null });
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [db, userId]);
  return nameplate;
}

/** Card colors are Pro only. */
export function nameplateAccentToken(accent: CardAccentKey | null, isPro: boolean): string | null {
  const applied = resolveAccent(accent, isPro);
  return applied ? accentToken(applied) : null;
}
