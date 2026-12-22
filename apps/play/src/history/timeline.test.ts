/**
 * Checks the shared timeline: the merge History and Profile share, and the compact recent-activity
 * slice with its rating deltas and personal-best flag.
 */

import { describe, expect, it } from 'vitest';

import type { AttemptHistoryEntry, DuelMatchRecord, SoloGameRecord } from '@trainer/data';

import { activityCopy } from '../copy/activity.js';
import { recentActivity } from './timeline.js';

function attempt(over: Partial<AttemptHistoryEntry> & { id: string }): AttemptHistoryEntry {
  return {
    userId: 'u1',
    puzzleId: 'p1',
    userLine: [],
    solved: true,
    score: 100,
    ratingAfter: 1500,
    rated: true,
    number: 1,
    difficulty: 1500,
    tags: [],
    createdAt: '2026-03-01T00:00:00Z',
    ...over,
  };
}

function solo(over: Partial<SoloGameRecord> & { id: string }): SoloGameRecord {
  return {
    userId: 'u1',
    startLevel: 18,
    score: 100000,
    lines: 100,
    level: 18,
    seed: 'ABCDEF',
    source: 'clone',
    backfilled: false,
    testGame: false,
    gameType: null,
    recording: 'replay',
    playedAt: '2026-03-01T00:00:00Z',
    ...over,
  };
}

function duel(
  id: string,
  createdAt: string,
  myScore: number,
  oppScore: number,
  myRatingAfter: number | null,
): DuelMatchRecord {
  return {
    match: {
      id,
      seed: 'ABCDEF',
      startLevel: 18,
      capLevel: 49,
      source: 'clone',
      playerA: 'u1',
      playerB: 'u2',
      ratings: {
        a: { rating: 1500, deviation: 60, volatility: 0.06 },
        b: { rating: 1500, deviation: 60, volatility: 0.06 },
      },
      rated: true,
      region: 'ntsc',
      botKey: null,
      botGameId: null,
      botScore: null,
      setId: null,
      gameNumber: 1,
      createdAt,
    },
    results: [
      {
        matchId: id,
        userId: 'u1',
        inputs: 'x',
        score: myScore,
        lines: 10,
        level: 18,
        endReason: 'topout',
        source: 'clone',
        verifiedOpponent: true,
        ratingAfter: myRatingAfter,
        createdAt,
      },
      {
        matchId: id,
        userId: 'u2',
        inputs: 'x',
        score: oppScore,
        lines: 8,
        level: 18,
        endReason: 'topout',
        source: 'clone',
        verifiedOpponent: true,
        ratingAfter: 1490,
        createdAt,
      },
    ],
  };
}

type Sources = Parameters<typeof recentActivity>[0];

const base = (over: Partial<Sources> = {}): Sources => ({
  attempts: [],
  solo: [],
  duels: [],
  userId: 'u1',
  ...over,
});

describe('recentActivity', () => {
  it('orders newest-first and honors the limit', () => {
    const rows = recentActivity(
      base({
        attempts: [
          attempt({ id: 'a1', createdAt: '2026-03-01T00:00:00Z' }),
          attempt({ id: 'a2', createdAt: '2026-03-05T00:00:00Z' }),
        ],
        solo: [solo({ id: 's1', playedAt: '2026-03-03T00:00:00Z' })],
      }),
      2,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].id).toBe('a2');
    expect(rows[1].id).toBe('s1');
  });

  it('uses each attempt exact persisted puzzle-rating movement', () => {
    const rows = recentActivity(
      base({
        attempts: [
          attempt({
            id: 'a1',
            ratingBefore: 1499.875,
            ratingAfter: 1500,
            createdAt: '2026-03-01T00:00:00Z',
          }),
          attempt({
            id: 'a2',
            ratingBefore: 1500,
            ratingAfter: 1512.375,
            createdAt: '2026-03-02T00:00:00Z',
          }),
        ],
      }),
      5,
    );
    const a2 = rows.find((r) => r.id === 'a2');
    expect(a2?.delta).toBe(12.375);
    expect(rows.find((r) => r.id === 'a1')?.delta).toBe(0.125);
  });

  it('falls back to consecutive post-ratings for legacy attempts', () => {
    const rows = recentActivity(
      base({
        attempts: [
          attempt({ id: 'a1', ratingAfter: 1500, createdAt: '2026-03-01T00:00:00Z' }),
          attempt({ id: 'a2', ratingAfter: 1512.375, createdAt: '2026-03-02T00:00:00Z' }),
        ],
      }),
      5,
    );
    expect(rows.find((r) => r.id === 'a2')?.delta).toBe(12.375);
    expect(rows.find((r) => r.id === 'a1')?.delta).toBeNull();
  });

  it('labels solved and missed puzzles with their tags', () => {
    const rows = recentActivity(
      base({ attempts: [attempt({ id: 'a1', solved: false, tags: ['t-spin', 'dig'] })] }),
      5,
    );
    expect(rows[0].title).toBe(activityCopy.missedPuzzle);
    expect(rows[0].meta).toContain('·');
  });

  it('reads the duel outcome, score pair, and rating delta from the match', () => {
    const rows = recentActivity(
      base({ duels: [duel('d1', '2026-03-01T00:00:00Z', 700, 400, 1540)] }),
      5,
    );
    expect(rows[0].title).toBe(activityCopy.duelWon);
    expect(rows[0].meta).toBe('700 - 400');
    expect(rows[0].delta).toBe(40); // 1540 post minus 1500 pre-match snapshot
  });

  it('flags the single game that set the personal best', () => {
    const rows = recentActivity(
      base({
        solo: [
          solo({ id: 's1', score: 300000, playedAt: '2026-03-01T00:00:00Z' }),
          solo({ id: 's2', score: 500000, playedAt: '2026-03-02T00:00:00Z' }),
        ],
      }),
      5,
    );
    expect(rows.find((r) => r.id === 's2')?.pb).toBe(true);
    expect(rows.find((r) => r.id === 's2')?.title).toBe(activityCopy.newPersonalBest);
    expect(rows.find((r) => r.id === 's1')?.pb).toBe(false);
  });

  it('flags only the earliest game when top scores tie', () => {
    const rows = recentActivity(
      base({
        solo: [
          solo({ id: 's1', score: 999999, playedAt: '2026-03-01T00:00:00Z' }),
          solo({ id: 's2', score: 999999, playedAt: '2026-03-02T00:00:00Z' }),
        ],
      }),
      5,
    );
    expect(rows.find((r) => r.id === 's1')?.pb).toBe(true);
    expect(rows.find((r) => r.id === 's2')?.pb).toBe(false);
  });

  it('trusts the authoritative personal best over a capped local recompute', () => {
    // Their real best is an older match we didn't load.
    const rows = recentActivity(
      base({ solo: [solo({ id: 's1', score: 600000, playedAt: '2026-03-05T00:00:00Z' })] }),
      5,
      900000,
    );
    expect(rows.find((r) => r.id === 's1')?.pb).toBe(false);
    expect(rows.find((r) => r.id === 's1')?.title).toBe(activityCopy.soloGame);
  });

  it('a supplied null personal best means NO record exists: nothing is crowned (2026-07-22)', () => {
    // A player whose only games are typed practice (Gym Crunch etc.)
    const rows = recentActivity(
      base({ solo: [solo({ id: 's1', score: 21000, playedAt: '2026-03-05T00:00:00Z' })] }),
      5,
      null,
    );
    expect(rows.find((r) => r.id === 's1')?.pb).toBe(false);
    expect(rows.find((r) => r.id === 's1')?.title).toBe(activityCopy.soloGame);
  });

  it('a practice game names its mode in the title and never counts toward the PB (owner ask, 2026-07-22)', () => {
    const rows = recentActivity(
      base({
        solo: [
          solo({
            id: 'p1',
            score: 900000,
            playedAt: '2026-03-05T00:00:00Z',
            gameType: 'crunch:15',
          }),
          solo({ id: 's1', score: 500000, playedAt: '2026-03-04T00:00:00Z' }),
        ],
      }),
      5,
    );
    expect(rows.find((r) => r.id === 'p1')?.title).toBe('Solo game (Crunch 15)');
    expect(rows.find((r) => r.id === 'p1')?.pb).toBe(false);
    // The ordinary game holds the record instead, despite the lower score.
    expect(rows.find((r) => r.id === 's1')?.pb).toBe(true);
  });
});
