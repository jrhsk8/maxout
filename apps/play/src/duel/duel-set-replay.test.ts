/** Checks the set-replay theater's pure math. */

import { describe, expect, it } from 'vitest';

import type { DuelMatchRecord, DuelResult } from '@trainer/data';

import { setGameViews, standingThrough } from './duel-set-replay.js';

const AT = '2026-07-15T00:00:00Z';
// Read as if it's the same day, because old matches stop being pending.
const FRESH = Date.parse('2026-07-15T00:10:00Z');

function result(over: Partial<DuelResult> & { userId: string }): DuelResult {
  return {
    matchId: 'm',
    inputs: 'AAAA',
    score: 0,
    lines: 0,
    level: 18,
    endReason: 'topout',
    source: 'clone',
    verifiedOpponent: true,
    ratingAfter: null,
    createdAt: AT,
    ...over,
  };
}

/** A set game from u1's side; omitting a score leaves that side's row unwritten (unreplayable). */
function game(
  id: string,
  gameNumber: number,
  over: {
    myScore?: number | null;
    oppScore?: number | null;
    myVerified?: boolean;
    oppVerified?: boolean;
    myEndReason?: DuelResult['endReason'];
    oppEndReason?: DuelResult['endReason'];
  } = {},
): DuelMatchRecord {
  const results: DuelResult[] = [];
  if (over.myScore != null) {
    results.push(
      result({
        matchId: id,
        userId: 'u1',
        score: over.myScore,
        verifiedOpponent: over.myVerified ?? true,
        endReason: over.myEndReason ?? 'topout',
      }),
    );
  }
  if (over.oppScore != null) {
    results.push(
      result({
        matchId: id,
        userId: 'u2',
        score: over.oppScore,
        verifiedOpponent: over.oppVerified ?? true,
        endReason: over.oppEndReason ?? 'topout',
      }),
    );
  }
  return {
    match: {
      id,
      seed: '00FF00',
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
      setId: 's1',
      gameNumber,
      createdAt: AT,
    },
    results,
  };
}

describe('setGameViews', () => {
  it('orders games 1 first regardless of the input order', () => {
    const views = setGameViews(
      [game('g2', 2, { myScore: 1, oppScore: 2 }), game('g1', 1, { myScore: 2, oppScore: 1 })],
      'u1',
    );
    expect(views.map((v) => v.record.match.id)).toEqual(['g1', 'g2']);
  });

  it('marks a game unreplayable when the opponent never submitted a log', () => {
    const views = setGameViews([game('g1', 1, { myScore: 2 })], 'u1', FRESH);
    expect(views[0].replayable).toBe(false);
    expect(views[0].outcome).toBe('pending');
  });

  it('marks a one-sided abandon decided (win/loss) but not replayable', () => {
    const views = setGameViews(
      [game('g1', 1, { myScore: 1000, oppScore: 200, oppEndReason: 'abandoned' })],
      'u1',
    );
    expect(views[0].outcome).toBe('win');
    expect(views[0].replayable).toBe(false);
  });

  it('marks a failed-verification game void', () => {
    const views = setGameViews(
      [game('g1', 1, { myScore: 500, oppScore: 400, oppVerified: false })],
      'u1',
    );
    expect(views[0].outcome).toBe('void');
  });

  it('reads the same outcome and replayability for a stranger as for player A', () => {
    // `setGameViews` now reads a non-participant through player A, so the view matches what u1
    // themself would see.
    const games = [
      game('g1', 1, { myScore: 600_000, oppScore: 300_000 }),
      game('g2', 2, { myScore: 400_000, oppScore: 500_000, oppEndReason: 'abandoned' }),
    ];
    const asPlayerA = setGameViews(games, 'u1');
    const asStranger = setGameViews(games, 'a-total-stranger-id');
    expect(asStranger).toEqual(asPlayerA);
    expect(asStranger[0].outcome).toBe('win');
    expect(asStranger[0].replayable).toBe(true);
  });
});

describe('standingThrough', () => {
  it('carries the running standing across a decided 2-1 set', () => {
    const views = setGameViews(
      [
        game('g1', 1, { myScore: 400000, oppScore: 500000 }),
        game('g2', 2, { myScore: 600000, oppScore: 300000 }),
        game('g3', 3, { myScore: 700000, oppScore: 650000 }),
      ],
      'u1',
    );
    expect(standingThrough(views, 0)).toEqual({ mine: 0, theirs: 1 });
    expect(standingThrough(views, 1)).toEqual({ mine: 1, theirs: 1 });
    expect(standingThrough(views, 2)).toEqual({ mine: 2, theirs: 1 });
  });

  it('reads a 2-0 sweep as a two-game set with no third game to step to', () => {
    const views = setGameViews(
      [
        game('g1', 1, { myScore: 600000, oppScore: 300000 }),
        game('g2', 2, { myScore: 700000, oppScore: 650000 }),
      ],
      'u1',
    );
    expect(views).toHaveLength(2);
    expect(standingThrough(views, 1)).toEqual({ mine: 2, theirs: 0 });
  });

  it('gives neither side a point for a draw or a voided game', () => {
    const views = setGameViews(
      [
        game('g1', 1, { myScore: 500000, oppScore: 500000 }),
        game('g2', 2, { myScore: 400000, oppScore: 380000, oppVerified: false }),
      ],
      'u1',
    );
    expect(standingThrough(views, 1)).toEqual({ mine: 0, theirs: 0 });
  });

  it('still counts a one-sided abandon toward the standing though it cannot replay', () => {
    const views = setGameViews(
      [
        game('g1', 1, { myScore: 600000, oppScore: 300000 }),
        game('g2', 2, { myScore: 900000, oppScore: 100000, oppEndReason: 'abandoned' }),
      ],
      'u1',
    );
    expect(views[1].replayable).toBe(false);
    expect(standingThrough(views, 1)).toEqual({ mine: 2, theirs: 0 });
  });
});
