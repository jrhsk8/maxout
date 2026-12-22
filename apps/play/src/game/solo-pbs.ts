/** Your best score and lines for each start level, saved in the browser. PAL is kept separate. */

import type { NesRegion } from '@trainer/game';

/** One start level's best recorded solo game. */
export interface SoloPb {
  score: number;
  lines: number;
  seed: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'solo-pbs';
const PAL_KEY = 'solo-pbs-pal';

export function loadPbs(storage: StorageLike, region: NesRegion = 'ntsc'): Record<number, SoloPb> {
  try {
    const raw = storage.getItem(region === 'pal' ? PAL_KEY : KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SoloPb>;
    const out: Record<number, SoloPb> = {};
    for (const [level, pb] of Object.entries(parsed)) {
      if (
        typeof pb?.score === 'number' &&
        typeof pb?.lines === 'number' &&
        typeof pb?.seed === 'string'
      ) {
        out[Number(level)] = pb;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function recordGame(
  storage: StorageLike,
  startLevel: number,
  game: SoloPb,
  region: NesRegion = 'ntsc',
): { pb: SoloPb; isNew: boolean } {
  const pbs = loadPbs(storage, region);
  const current = pbs[startLevel];
  recordTopScore(storage, game.score, region);
  if (current && current.score >= game.score) return { pb: current, isNew: false };
  pbs[startLevel] = game;
  try {
    storage.setItem(region === 'pal' ? PAL_KEY : KEY, JSON.stringify(pbs));
  } catch {
    // It still shows until they leave.
  }
  return { pb: game, isNew: true };
}

const TOP_KEY = 'clone-top-score';
const PAL_TOP_KEY = 'clone-top-score-pal';

/** The region's overall top score, or null before any finished game. */
export function loadTopScore(storage: StorageLike, region: NesRegion = 'ntsc'): number | null {
  const raw = storage.getItem(region === 'pal' ? PAL_TOP_KEY : TOP_KEY);
  const parsed = raw === null ? NaN : Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function recordTopScore(
  storage: StorageLike,
  score: number,
  region: NesRegion = 'ntsc',
): boolean {
  const top = loadTopScore(storage, region);
  if (top !== null && top >= score) return false;
  try {
    storage.setItem(region === 'pal' ? PAL_TOP_KEY : TOP_KEY, String(score));
  } catch {
    // It still shows until they leave.
  }
  return true;
}
