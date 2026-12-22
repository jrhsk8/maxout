/**
 * The Solo filter model's rules: what each filter narrows, and the count the collapsed Filters
 * button prints.
 */

import { describe, expect, it } from 'vitest';

import type { SoloGameRecord } from '@trainer/data';

import {
  ALL_SOLO_FILTERS,
  filterSoloGames,
  narrowedFilterCount,
  soloKindOf,
  soloStartLevels,
  toggleFilterKey,
} from './solo-filters.js';

const game = (over: Partial<SoloGameRecord>): SoloGameRecord =>
  ({
    id: over.id ?? 'g1',
    userId: 'u1',
    startLevel: 18,
    score: 100000,
    lines: 50,
    level: 20,
    seed: 'A1B2C3',
    source: 'clone',
    recording: 'replay',
    gameType: null,
    testGame: false,
    backfilled: false,
    playedAt: '2026-07-01T00:00:00.000Z',
    ...over,
  }) as SoloGameRecord;

describe('solo filter model', () => {
  it('shows every game when nothing is narrowed', () => {
    const games = [
      game({ id: 'a', source: 'console' }),
      game({ id: 'b', source: 'video', recording: null }),
      game({ id: 'c', gameType: 'pal' }),
    ];
    expect(filterSoloGames(games, ALL_SOLO_FILTERS).map((g) => g.id)).toEqual(['a', 'b', 'c']);
  });

  it('reads PAL and the practice types apart from an ordinary A-Type game', () => {
    expect(soloKindOf(game({ gameType: null }))).toBe('atype');
    expect(soloKindOf(game({ gameType: 'pal' }))).toBe('pal');
    expect(soloKindOf(game({ gameType: 'floor:4' }))).toBe('practice');
  });

  it('narrows by source, keeping the ORs inside a group', () => {
    const games = [
      game({ id: 'a', source: 'console' }),
      game({ id: 'b', source: 'video' }),
      game({ id: 'c', source: 'clone' }),
    ];
    const f = { ...ALL_SOLO_FILTERS, sources: new Set(['console', 'video'] as const) };
    expect(filterSoloGames(games, f).map((g) => g.id)).toEqual(['a', 'b']);
  });

  it('counts a stub recording as not recorded', () => {
    const games = [
      game({ id: 'full', recording: 'replay' }),
      game({ id: 'stub', recording: 'stub' }),
      game({ id: 'none', recording: null }),
    ];
    const f = { ...ALL_SOLO_FILTERS, recordings: new Set(['recorded'] as const) };
    expect(filterSoloGames(games, f).map((g) => g.id)).toEqual(['full']);
  });

  it('lists only the start levels actually played, low to high', () => {
    const games = [game({ startLevel: 19 }), game({ startLevel: 5 }), game({ startLevel: 19 })];
    expect(soloStartLevels(games)).toEqual([5, 19]);
  });

  it('hides only the start levels deliberately turned off', () => {
    const games = [
      game({ id: 'a', startLevel: 18 }),
      game({ id: 'b', startLevel: 19 }),
      game({ id: 'c', startLevel: 29 }),
    ];
    const f = { ...ALL_SOLO_FILTERS, excludedStarts: new Set([19]) };
    expect(filterSoloGames(games, f).map((g) => g.id)).toEqual(['a', 'c']);
  });

  it('shows a start level that only appears after the log loads', () => {
    const later = [game({ id: 'new', startLevel: 12 })];
    expect(filterSoloGames(later, ALL_SOLO_FILTERS).map((g) => g.id)).toEqual(['new']);
  });

  it('narrows to favorited games only when that box is ticked', () => {
    const games = [game({ id: 'fav' }), game({ id: 'plain' })];
    const isFav = (g: SoloGameRecord) => g.id === 'fav';
    expect(filterSoloGames(games, ALL_SOLO_FILTERS, isFav).map((g) => g.id)).toEqual([
      'fav',
      'plain',
    ]);
    const f = { ...ALL_SOLO_FILTERS, favoritedOnly: true };
    expect(filterSoloGames(games, f, isFav).map((g) => g.id)).toEqual(['fav']);
  });

  it('counts narrowed groups, not ticks, for the Filters button', () => {
    const levels = [18, 19];
    expect(narrowedFilterCount(ALL_SOLO_FILTERS, levels)).toBe(0);
    const oneGroup = { ...ALL_SOLO_FILTERS, sources: new Set(['console'] as const) };
    expect(narrowedFilterCount(oneGroup, levels)).toBe(1);
    const twoGroups = { ...oneGroup, favoritedOnly: true };
    expect(narrowedFilterCount(twoGroups, levels)).toBe(2);
  });

  it('does not count a start exclusion for a level no longer in the log', () => {
    // A player filters out level 29, then deletes every level-29 game.
    const stale = { ...ALL_SOLO_FILTERS, excludedStarts: new Set([29]) };
    expect(narrowedFilterCount(stale, [18, 19])).toBe(0);
    expect(narrowedFilterCount(stale, [18, 29])).toBe(1);
  });

  it('toggles a key without mutating the set it was given', () => {
    const before = new Set(['console'] as const);
    const after = toggleFilterKey(before, 'console');
    expect([...before]).toEqual(['console']);
    expect([...after]).toEqual([]);
  });
});
