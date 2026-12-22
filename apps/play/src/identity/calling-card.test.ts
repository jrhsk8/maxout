/**
 * The calling-card core: the stat-key vocabulary, the trio resolution, the per-key value+label
 * rendering, and the Pro-gated accent.
 */

import { describe, expect, it } from 'vitest';

import {
  accentToken,
  CARD_STAT_KEYS,
  type CardStats,
  cardTrio,
  resolveAccent,
  resolveSlot,
} from './calling-card.js';

function stats(over: Partial<CardStats> = {}): CardStats {
  return {
    solo: {
      reachedLevel: 30,
      maxouts: 22,
      rollovers: 0,
      best: 1048650,
      games: 140,
      lines: 39210,
      startLevel: 29,
    },
    ranked: { rating: 1487, wins: 12, losses: 8, games: 20 },
    puzzles: { rating: 1987, solved: 4215, rank: { rank: 34, total: 900 }, ratedCount: 5000 },
    ...over,
  };
}

describe('cardTrio', () => {
  it('falls back to the legacy default trio when no slots are stored', () => {
    expect(cardTrio(null, stats())).toEqual([
      'solo.reachedLevel',
      'solo.maxouts',
      'solo.bestScore',
    ]);
  });

  it('swaps default slot 2 to rollovers once one exists', () => {
    const trio = cardTrio(null, stats({ solo: { ...stats().solo, rollovers: 1 } }));
    expect(trio[1]).toBe('solo.rollovers');
  });

  it('uses the stored trio verbatim when set, ignoring the default swap', () => {
    const trio = cardTrio(
      ['puzzles.rating', 'puzzles.solved', 'puzzles.rank'],
      stats({ solo: { ...stats().solo, rollovers: 3 } }),
    );
    expect(trio).toEqual(['puzzles.rating', 'puzzles.solved', 'puzzles.rank']);
  });
});

describe('resolveSlot', () => {
  it('renders the lead solo stats with captions that name their mode', () => {
    expect(resolveSlot('solo.reachedLevel', stats())).toEqual({
      value: 'Lv 30',
      label: 'solo level reached',
    });
    expect(resolveSlot('solo.bestScore', stats())).toEqual({
      value: '1,048,650',
      label: 'solo best score',
    });
    expect(resolveSlot('solo.maxouts', stats())).toEqual({ value: '22', label: 'solo maxouts' });
  });

  it('renders ranked record as wins-losses and puzzles rank with a hash, each naming its pool', () => {
    expect(resolveSlot('ranked.record', stats())).toEqual({
      value: '12-8',
      label: 'ranked record',
    });
    expect(resolveSlot('puzzles.rank', stats())).toEqual({ value: '#34', label: 'puzzles rank' });
    expect(resolveSlot('puzzles.accuracy', stats())).toEqual({
      value: '84%',
      label: 'puzzles accuracy',
    });
  });

  it('shows a dash for a stat the player has no data for', () => {
    const empty = stats({
      solo: {
        reachedLevel: null,
        maxouts: 0,
        rollovers: 0,
        best: null,
        games: 0,
        lines: 0,
        startLevel: null,
      },
      ranked: { rating: null, wins: 0, losses: 0, games: 0 },
      puzzles: { rating: null, solved: 0, rank: null, ratedCount: 0 },
    });
    expect(resolveSlot('solo.reachedLevel', empty).value).toBe('-');
    expect(resolveSlot('ranked.rating', empty).value).toBe('-');
    expect(resolveSlot('puzzles.rank', empty).value).toBe('-');
  });

  it('covers every declared stat key', () => {
    for (const key of CARD_STAT_KEYS) {
      const slot = resolveSlot(key, stats());
      expect(slot.label.length, key).toBeGreaterThan(0);
      expect(slot.value.length, key).toBeGreaterThan(0);
    }
  });
});

describe('resolveAccent', () => {
  it('honors a Pro accent choice', () => {
    expect(resolveAccent('teal', true)).toBe('teal');
  });

  it('drops the accent for a free player, the way a Pro lapse reverts the glitch', () => {
    expect(resolveAccent('teal', false)).toBeNull();
  });

  it('is null when nothing is chosen', () => {
    expect(resolveAccent(null, true)).toBeNull();
  });

  it('maps each accent key to an existing design token', () => {
    expect(accentToken('clay')).toBe('var(--accent)');
    expect(accentToken('teal')).toBe('var(--nes-teal)');
    expect(accentToken('lavender')).toBe('var(--tag-stack)');
  });
});
