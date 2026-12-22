/** Combines a saved avatar or flag change with what was there before. */

import type { PlayerProfile } from '@trainer/data';

const DEFAULT_PLAYER_PROFILE: Omit<PlayerProfile, 'userId'> = {
  piece: null,
  rotation: null,
  level: null,
  scale: null,
  glitchLevel: null,
  country: null,
  cardSlots: null,
  cardAccent: null,
};

export function mergePlayerProfile(
  prev: PlayerProfile | null,
  patch: Partial<Omit<PlayerProfile, 'userId'>>,
  userId: string,
): PlayerProfile {
  return { ...DEFAULT_PLAYER_PROFILE, ...prev, userId, ...patch };
}
