/** Works out what a calling card shows from the stats a player picked. */

import type { CardAccentKey, CardStatKey, PuzzleRankPercentile } from '@trainer/data';
import { isCardStatKey } from '@trainer/data';

export { CARD_STAT_KEYS, CARD_ACCENT_KEYS } from '@trainer/data';
export type { CardStatKey, CardAccentKey } from '@trainer/data';

export interface CardStats {
  solo: {
    reachedLevel: number | null;
    maxouts: number;
    rollovers: number;
    best: number | null;
    games: number;
    lines: number;
    startLevel: number | null;
  };
  ranked: {
    rating: number | null;
    wins: number;
    losses: number;
    games: number;
  };
  puzzles: {
    rating: number | null;
    solved: number;
    rank: PuzzleRankPercentile | null;
    ratedCount: number;
  };
}

export interface CardSlot {
  value: string;
  label: string;
}

/** The card's play mode, used to group the studio's stat picker. */
export type CardStatMode = 'solo' | 'ranked' | 'puzzles';

export const CARD_STAT_GROUPS: readonly { mode: CardStatMode; keys: readonly CardStatKey[] }[] = [
  {
    mode: 'solo',
    keys: [
      'solo.reachedLevel',
      'solo.maxouts',
      'solo.rollovers',
      'solo.bestScore',
      'solo.games',
      'solo.lines',
      'solo.startLevel',
    ],
  },
  { mode: 'ranked', keys: ['ranked.rating', 'ranked.record', 'ranked.games'] },
  {
    mode: 'puzzles',
    keys: ['puzzles.rating', 'puzzles.solved', 'puzzles.rank', 'puzzles.accuracy'],
  },
];

/** Use what they picked, even if a default would look better. */
export function cardTrio(
  slots: readonly (CardStatKey | null)[] | null,
  stats: CardStats,
): [CardStatKey, CardStatKey, CardStatKey] {
  const fallback: [CardStatKey, CardStatKey, CardStatKey] = [
    'solo.reachedLevel',
    stats.solo.rollovers >= 1 ? 'solo.rollovers' : 'solo.maxouts',
    'solo.bestScore',
  ];
  // If we don't know a saved stat, use the default for that slot.
  const at = (i: number): CardStatKey | null =>
    isCardStatKey(slots?.[i]) ? (slots![i] as CardStatKey) : null;
  const s0 = at(0);
  if (!s0) return fallback;
  return [s0, at(1) ?? fallback[1], at(2) ?? fallback[2]];
}

const DASH = '-';
const num = (n: number) => Math.round(n).toLocaleString();

export function resolveSlot(key: CardStatKey, stats: CardStats): CardSlot {
  const { solo, ranked, puzzles } = stats;
  switch (key) {
    case 'solo.reachedLevel':
      return {
        value: solo.reachedLevel !== null ? `Lv ${solo.reachedLevel}` : DASH,
        label: 'solo level reached',
      };
    case 'solo.maxouts':
      return { value: num(solo.maxouts), label: 'solo maxouts' };
    case 'solo.rollovers':
      return { value: num(solo.rollovers), label: 'solo rollovers' };
    case 'solo.bestScore':
      return { value: solo.best !== null ? num(solo.best) : DASH, label: 'solo best score' };
    case 'solo.games':
      return { value: num(solo.games), label: 'solo games played' };
    case 'solo.lines':
      return { value: num(solo.lines), label: 'solo lines cleared' };
    case 'solo.startLevel':
      return {
        value: solo.startLevel !== null ? `Lv ${solo.startLevel}` : DASH,
        label: 'solo start level',
      };
    case 'ranked.rating':
      return { value: ranked.rating !== null ? num(ranked.rating) : DASH, label: 'ranked rating' };
    case 'ranked.record':
      return { value: `${ranked.wins}-${ranked.losses}`, label: 'ranked record' };
    case 'ranked.games':
      return { value: num(ranked.games), label: 'ranked games' };
    case 'puzzles.rating':
      return {
        value: puzzles.rating !== null ? num(puzzles.rating) : DASH,
        label: 'puzzles rating',
      };
    case 'puzzles.solved':
      return { value: num(puzzles.solved), label: 'puzzles solved' };
    case 'puzzles.rank':
      return { value: puzzles.rank ? `#${puzzles.rank.rank}` : DASH, label: 'puzzles rank' };
    case 'puzzles.accuracy':
      return {
        value:
          puzzles.ratedCount > 0
            ? `${Math.round((puzzles.solved / puzzles.ratedCount) * 100)}%`
            : DASH,
        label: 'puzzles accuracy',
      };
  }
}

/** Card colors are Pro only. */
export function resolveAccent(accent: CardAccentKey | null, isPro: boolean): CardAccentKey | null {
  return isPro ? accent : null;
}

const ACCENT_TOKENS: Record<CardAccentKey, string> = {
  clay: 'var(--accent)',
  blue: 'var(--nes-blue-soft)',
  teal: 'var(--nes-teal)',
  orange: 'var(--nes-orange)',
  lavender: 'var(--tag-stack)',
};

export function accentToken(accent: CardAccentKey): string {
  return ACCENT_TOKENS[accent];
}
