/**
 * Checks the pure History shaping: a ranked row shows a rating trajectory only beside a settled
 * outcome, a New PB is a solo score that advanced the running max with lab test games excluded, and
 * the Ranked table folds set games under one expandable entry per set while Bo1 games stay flat.
 */

import { describe, expect, it } from 'vitest';

import type { DuelMatchRecord, DuelResult, DuelSet, SoloGameRecord } from '@trainer/data';

import {
  arrangeRankedEntries,
  historyReaches29,
  pbSetterIds,
  type RankedRow,
  toRankedRow,
} from './history-arrange.js';

const AT = '2026-03-01T00:00:00Z';
// Pending matches stop counting after an hour, so the time matters.
const FRESH = Date.parse('2026-03-01T00:30:00Z');
const STALE = Date.parse('2026-03-01T02:00:00Z');

function record(results: DuelResult[]): DuelMatchRecord {
  return {
    match: {
      id: 'm1',
      seed: 'ABCDEF',
      startLevel: 18,
      capLevel: 49,
      source: 'clone',
      playerA: 'u1',
      playerB: 'u2',
      ratings: {
        a: { rating: 1500, deviation: 60, volatility: 0.06 },
        b: { rating: 1490, deviation: 60, volatility: 0.06 },
      },
      rated: true,
      region: 'ntsc',
      botKey: null,
      botGameId: null,
      botScore: null,
      setId: null,
      gameNumber: 1,
      createdAt: AT,
    },
    results,
  };
}

const mine = (over: Partial<DuelResult> = {}): DuelResult => ({
  matchId: 'm1',
  userId: 'u1',
  inputs: 'x',
  score: 500,
  lines: 10,
  level: 18,
  endReason: 'topout',
  source: 'clone',
  verifiedOpponent: true,
  ratingAfter: 1512,
  createdAt: AT,
  ...over,
});
const theirs = (over: Partial<DuelResult> = {}): DuelResult => ({
  matchId: 'm1',
  userId: 'u2',
  inputs: 'x',
  score: 400,
  lines: 8,
  level: 18,
  endReason: 'topout',
  source: 'clone',
  verifiedOpponent: true,
  ratingAfter: 1478,
  createdAt: AT,
  ...over,
});

const USERNAMES = new Map<string, string>();
const TAGS = new Map<string, never[]>();
const BOTS = new Map<string, string>();

describe('toRankedRow', () => {
  it('shows the rating trajectory beside a settled win', () => {
    const row = toRankedRow(record([mine(), theirs()]), 'u1', USERNAMES, TAGS as never, BOTS);
    expect(row.outcome).toBe('win');
    expect(row.rating).toEqual({ before: 1500, after: 1512 });
  });

  it('hides the rating while the outcome is still pending (opponent has not submitted)', () => {
    const row = toRankedRow(record([mine()]), 'u1', USERNAMES, TAGS as never, BOTS, FRESH);
    expect(row.outcome).toBe('pending');
    expect(row.rating).toBeNull();
  });

  it('voids a pending row once it has aged past an hour', () => {
    const row = toRankedRow(record([mine()]), 'u1', USERNAMES, TAGS as never, BOTS, STALE);
    expect(row.outcome).toBe('void');
    expect(row.rating).toBeNull();
  });
});

describe('arrangeRankedEntries', () => {
  const rowFor = (
    matchId: string,
    over: {
      setId?: string | null;
      gameNumber?: number;
      createdAt?: string;
      outcome?: RankedRow['outcome'];
    } = {},
  ): RankedRow => {
    const base = record([mine({ matchId }), theirs({ matchId })]);
    return {
      ...toRankedRow(base, 'u1', USERNAMES, TAGS as never, BOTS),
      outcome: over.outcome ?? 'win',
      record: {
        ...base,
        match: {
          ...base.match,
          id: matchId,
          setId: over.setId ?? null,
          gameNumber: over.gameNumber ?? 1,
          createdAt: over.createdAt ?? AT,
        },
      },
    };
  };
  const set = (over: Partial<DuelSet> = {}): DuelSet => ({
    id: 's1',
    format: 'bo3',
    playerA: 'u1',
    playerB: 'u2',
    aWins: 2,
    bWins: 1,
    status: 'complete',
    createdAt: AT,
    updatedAt: AT,
    ...over,
  });

  it('groups set games under one entry, game 1 first, and keeps Bo1 games flat', () => {
    const rows = [
      rowFor('g2', { setId: 's1', gameNumber: 2 }),
      rowFor('g1', { setId: 's1', gameNumber: 1 }),
      rowFor('solo-game', { createdAt: '2026-03-02T00:00:00Z' }),
    ];
    const entries = arrangeRankedEntries(rows, [set()], 'u1');
    expect(entries.map((e) => e.kind)).toEqual(['single', 'set']);
    const setEntry = entries[1] as Extract<(typeof entries)[number], { kind: 'set' }>;
    expect(setEntry.rows.map((r) => r.record.match.id)).toEqual(['g1', 'g2']);
    expect(setEntry.myWins).toBe(2);
    expect(setEntry.oppWins).toBe(1);
    expect(setEntry.outcome).toBe('win');
  });

  it('reads the standing from this player side and maps terminal statuses to badges', () => {
    const asB = set({ playerA: 'u2', playerB: 'u1', aWins: 2, bWins: 0 });
    const entries = arrangeRankedEntries([], [asB], 'u1');
    const entry = entries[0] as Extract<(typeof entries)[number], { kind: 'set' }>;
    expect(entry.myWins).toBe(0);
    expect(entry.outcome).toBe('loss');
    const abandoned = arrangeRankedEntries(
      [],
      [set({ status: 'abandoned', aWins: 1, bWins: 0 })],
      'u1',
    );
    expect((abandoned[0] as { outcome: string }).outcome).toBe('abandoned');
    const live = arrangeRankedEntries(
      [],
      [set({ status: 'live', aWins: 1, bWins: 1 })],
      'u1',
      FRESH,
    );
    expect((live[0] as { outcome: string }).outcome).toBe('pending');
    const staleLive = arrangeRankedEntries(
      [],
      [set({ status: 'live', aWins: 1, bWins: 1 })],
      'u1',
      STALE,
    );
    expect((staleLive[0] as { outcome: string }).outcome).toBe('void');
  });

  it('keeps a set-tagged game visible as a flat row when its set row did not load', () => {
    const rows = [rowFor('orphan', { setId: 'missing-set' })];
    const entries = arrangeRankedEntries(rows, [], 'u1');
    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe('single');
  });
});

describe('pbSetterIds', () => {
  const game = (id: string, score: number, over: Partial<SoloGameRecord> = {}): SoloGameRecord => ({
    id,
    userId: 'u1',
    seed: null,
    startLevel: 18,
    score,
    lines: 10,
    level: 18,
    source: 'console',
    testGame: false,
    backfilled: false,
    gameType: null,
    recording: 'replay',
    playedAt: AT,
    ...over,
  });

  it('flags only the scores that advanced the running best, ignoring test games', () => {
    const games = [
      game('a', 100, { playedAt: '2026-03-01T00:00:00Z' }),
      game('b', 90, { playedAt: '2026-03-02T00:00:00Z' }), // not a new best
      game('c', 150, { playedAt: '2026-03-03T00:00:00Z' }),
      game('t', 999, { playedAt: '2026-03-04T00:00:00Z', testGame: true }),
    ];
    expect(pbSetterIds(games)).toEqual(new Set(['a', 'c']));
  });

  it('never flags a typed game, even one that outscores the standard best', () => {
    const games = [
      game('a', 100, { playedAt: '2026-03-01T00:00:00Z' }),
      game('trans', 500, { playedAt: '2026-03-02T00:00:00Z', gameType: 'transition' }),
      game('c', 150, { playedAt: '2026-03-03T00:00:00Z' }), // still a new standard best over 'a'
    ];
    expect(pbSetterIds(games)).toEqual(new Set(['a', 'c']));
  });
});

describe('historyReaches29', () => {
  const solo = (id: string, level: number): SoloGameRecord => ({
    id,
    userId: 'u1',
    seed: null,
    startLevel: 18,
    score: 100,
    lines: 10,
    level,
    source: 'clone',
    testGame: false,
    backfilled: false,
    gameType: null,
    recording: 'replay',
    playedAt: AT,
  });

  it('stays false while nothing recorded reaches level 29', () => {
    const ranked = [toRankedRow(record([mine(), theirs()]), 'u1', USERNAMES, TAGS as never, BOTS)];
    expect(historyReaches29([solo('a', 18), solo('b', 24)], ranked, 'u1')).toBe(false);
    expect(historyReaches29([], [], 'u1')).toBe(false);
  });

  it('flips on a solo game that reached 29', () => {
    expect(historyReaches29([solo('a', 18), solo('c', 30)], [], 'u1')).toBe(true);
  });

  it('counts my own ranked side reaching 29, never the opponent side', () => {
    const my29 = [
      toRankedRow(record([mine({ level: 29 }), theirs()]), 'u1', USERNAMES, TAGS as never, BOTS),
    ];
    const theirs29 = [
      toRankedRow(record([mine(), theirs({ level: 31 })]), 'u1', USERNAMES, TAGS as never, BOTS),
    ];
    expect(historyReaches29([], my29, 'u1')).toBe(true);
    expect(historyReaches29([], theirs29, 'u1')).toBe(false);
  });
});
