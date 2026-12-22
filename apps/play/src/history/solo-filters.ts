/** The solo game filters. */

import type { SoloGameRecord } from '@trainer/data';

export type SoloSource = SoloGameRecord['source'];
export type SoloKind = 'atype' | 'pal' | 'practice';
export type SoloRecording = 'recorded' | 'not';

export const SOLO_SOURCES: readonly SoloSource[] = ['console', 'video', 'clone'];
export const SOLO_KINDS: readonly SoloKind[] = ['atype', 'pal', 'practice'];
export const SOLO_RECORDINGS: readonly SoloRecording[] = ['recorded', 'not'];

export interface SoloFilters {
  sources: ReadonlySet<SoloSource>;
  kinds: ReadonlySet<SoloKind>;
  recordings: ReadonlySet<SoloRecording>;
  excludedStarts: ReadonlySet<number>;
  favoritedOnly: boolean;
}

export const ALL_SOLO_FILTERS: SoloFilters = {
  sources: new Set(SOLO_SOURCES),
  kinds: new Set(SOLO_KINDS),
  recordings: new Set(SOLO_RECORDINGS),
  excludedStarts: new Set(),
  favoritedOnly: false,
};

/** A normal game has no type stored. */
export function soloKindOf(g: SoloGameRecord): SoloKind {
  if (g.gameType === 'pal') return 'pal';
  return g.gameType != null ? 'practice' : 'atype';
}

/** A game's recording state: only a full replay counts as recorded. */
export function soloRecordingOf(g: SoloGameRecord): SoloRecording {
  return g.recording === 'replay' ? 'recorded' : 'not';
}

/** Only the levels they've played. */
export function soloStartLevels(games: readonly SoloGameRecord[]): number[] {
  return [...new Set(games.map((g) => g.startLevel))].sort((a, b) => a - b);
}

export function toggleFilterKey<T>(set: ReadonlySet<T>, key: T): Set<T> {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function filterSoloGames(
  games: readonly SoloGameRecord[],
  f: SoloFilters,
  isFavorited?: (g: SoloGameRecord) => boolean,
): SoloGameRecord[] {
  return games.filter((g) => {
    if (!f.sources.has(g.source)) return false;
    if (!f.kinds.has(soloKindOf(g))) return false;
    if (!f.recordings.has(soloRecordingOf(g))) return false;
    if (f.excludedStarts.has(g.startLevel)) return false;
    if (f.favoritedOnly && isFavorited && !isFavorited(g)) return false;
    return true;
  });
}

export function narrowedFilterCount(f: SoloFilters, levels: readonly number[]): number {
  let n = 0;
  if (f.sources.size < SOLO_SOURCES.length) n++;
  if (f.kinds.size < SOLO_KINDS.length) n++;
  if (f.recordings.size < SOLO_RECORDINGS.length) n++;
  // Ignore levels they don't have games on anymore, or the button looks on for no reason.
  if (levels.some((lv) => f.excludedStarts.has(lv))) n++;
  if (f.favoritedOnly) n++;
  return n;
}
