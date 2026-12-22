/**
 * Remembers the coach's main point from each game you analyze, so Home can show it. Working it out
 * takes a few seconds.
 */

import type { Recommendation } from '../coaching/index.js';
import type { StorageLike } from '../game/solo-pbs.js';

export interface CoachNote {
  rec: Recommendation;
  /** Null when it isn't about one piece. */
  piece: number | null;
}

const KEEP = 12;

const KINDS: readonly Recommendation['kind'][] = ['clean', 'all-scramble', 'habit', 'biggest-miss'];

const keyFor = (userId: string) => `coach-notes:${userId}`;

type Stored = [gameId: string, note: CoachNote][];

function load(storage: StorageLike, userId: string): Stored {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(keyFor(userId)) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return (parsed as Stored).filter(
      (e) => Array.isArray(e) && typeof e[0] === 'string' && KINDS.includes(e[1]?.rec?.kind),
    );
  } catch {
    return [];
  }
}

/** Remembers one game's read, replacing any earlier read of the same game. */
export function saveCoachNote(
  storage: StorageLike,
  userId: string,
  gameId: string,
  note: CoachNote,
): void {
  const rest = load(storage, userId).filter(([id]) => id !== gameId);
  try {
    storage.setItem(keyFor(userId), JSON.stringify([[gameId, note], ...rest].slice(0, KEEP)));
  } catch {
    // Home just won't have it.
  }
}

/** This player's remembered reads, by game id. */
export function loadCoachNotes(storage: StorageLike, userId: string): Map<string, CoachNote> {
  return new Map(load(storage, userId));
}
