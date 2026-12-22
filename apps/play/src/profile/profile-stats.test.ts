/**
 * Checks the profile identity-hub derivations: earned-stat filtering, the trend series that feed
 * the sparklines, and the recent-form delta.
 */

import { describe, expect, it } from 'vitest';

import type { DuelMatchRecord } from '@trainer/data';

import {
  duelRatingSeries,
  linesCleared,
  maxLevelReached,
  MAXOUT_SCORE,
  maxoutCount,
  mostCommonStartLevel,
  personalBestSeries,
  puzzleRatingSeries,
  type RatingPoint,
  recentRatingDelta,
  ROLLOVER_SCORE,
  rolloverCount,
  soloGamesPlayed,
  type SoloStatGame,
  topPercentile,
} from './profile-stats.js';

/** A solo game with sane defaults; override only what a case cares about. */
function game(over: Partial<SoloStatGame> = {}): SoloStatGame {
  return {
    startLevel: 18,
    level: 18,
    score: 100000,
    lines: 120,
    testGame: false,
    playedAt: '2026-03-01T00:00:00Z',
    ...over,
  };
}

describe('topPercentile (the "Top N%" standing)', () => {
  it('rounds rank-over-total, floors the very best at 1, and is null without a ranking', () => {
    expect(topPercentile({ rank: 1, total: 200 })).toBe(1); // floored, not 0 or 0.5
    expect(topPercentile({ rank: 50, total: 200 })).toBe(25);
    expect(topPercentile({ rank: 200, total: 200 })).toBe(100);
    expect(topPercentile(null)).toBeNull();
    expect(topPercentile({ rank: 3, total: 0 })).toBeNull();
  });
});

describe('soloGamesPlayed and linesCleared (calling-card stats)', () => {
  it('counts earned games and sums their lines, ignoring lab test games', () => {
    const games = [
      game({ lines: 100 }),
      game({ lines: 230 }),
      game({ lines: 999, testGame: true }),
    ];
    expect(soloGamesPlayed(games)).toBe(2);
    expect(linesCleared(games)).toBe(330);
  });

  it('is zero with no earned games', () => {
    expect(soloGamesPlayed([])).toBe(0);
    expect(linesCleared([])).toBe(0);
  });
});

describe('mostCommonStartLevel (the "Level N starter" line)', () => {
  it('is the modal start level across earned games', () => {
    const games = [game({ startLevel: 19 }), game({ startLevel: 18 }), game({ startLevel: 19 })];
    expect(mostCommonStartLevel(games)).toBe(19);
  });

  it('breaks ties toward the lower level for a stable result', () => {
    const games = [game({ startLevel: 19 }), game({ startLevel: 18 })];
    expect(mostCommonStartLevel(games)).toBe(18);
  });

  it('ignores lab test games and is null when nothing is earned', () => {
    expect(mostCommonStartLevel([game({ startLevel: 15, testGame: true })])).toBeNull();
    expect(mostCommonStartLevel([])).toBeNull();
  });
});

describe('maxLevelReached / maxoutCount (on the calling card)', () => {
  it('reports the highest earned level, null when none', () => {
    expect(maxLevelReached([game({ level: 22 }), game({ level: 29 })])).toBe(29);
    expect(maxLevelReached([game({ level: 40, testGame: true })])).toBeNull();
  });

  it('only counts levels advanced to, never a level merely started on (owner ruling 2026-07-24)', () => {
    expect(maxLevelReached([game({ startLevel: 29, level: 29 })])).toBeNull();
    // A high no-transition start does not outrank a lower level actually earned.
    expect(
      maxLevelReached([game({ startLevel: 29, level: 29 }), game({ startLevel: 18, level: 19 })]),
    ).toBe(19);
  });

  it('counts only earned games at or above the maxout score', () => {
    const games = [
      game({ score: MAXOUT_SCORE }),
      game({ score: MAXOUT_SCORE + 500 }),
      game({ score: 999998 }),
      game({ score: MAXOUT_SCORE, testGame: true }),
    ];
    expect(maxoutCount(games)).toBe(2);
  });

  it('counts rollovers at or above 1.6M, earned games only', () => {
    const games = [
      game({ score: ROLLOVER_SCORE }), // exactly on the line counts
      game({ score: 1_753_360 }),
      game({ score: 1_599_999 }), // a maxout, not a rollover
      game({ score: ROLLOVER_SCORE, testGame: true }), // lab games are never earned
    ];
    expect(rolloverCount(games)).toBe(2);
    expect(maxoutCount(games)).toBe(3);
  });
});

describe('puzzleRatingSeries (the puzzle sparkline)', () => {
  const p = (ratingAfter: number | null, createdAt: string): RatingPoint => ({
    ratingAfter,
    createdAt,
  });

  it('is chronological and drops null rating points', () => {
    const points = [
      p(1600, '2026-03-03T00:00:00Z'),
      p(null, '2026-03-02T00:00:00Z'),
      p(1500, '2026-03-01T00:00:00Z'),
    ];
    expect(puzzleRatingSeries(points)).toEqual([1500, 1600]);
  });
});

describe('personalBestSeries (the PB climb)', () => {
  it('is a non-decreasing running max over earned games, oldest first', () => {
    const games = [
      game({ score: 300000, playedAt: '2026-03-02T00:00:00Z' }),
      game({ score: 200000, playedAt: '2026-03-01T00:00:00Z' }),
      game({ score: 250000, playedAt: '2026-03-03T00:00:00Z' }),
      game({ score: 999999, testGame: true, playedAt: '2026-03-04T00:00:00Z' }),
    ];
    expect(personalBestSeries(games)).toEqual([200000, 300000, 300000]);
  });
});

describe('recentRatingDelta (the stat-card arrow)', () => {
  it('keeps the precise change over the window', () => {
    expect(recentRatingDelta([1500, 1510, 1547.375], 10)).toBe(47.375);
  });

  it('measures only across the window, not the whole history', () => {
    const series = [1000, 1500, 1510, 1520];
    expect(recentRatingDelta(series, 2)).toBe(20);
  });

  it('is null with fewer than two points', () => {
    expect(recentRatingDelta([1500])).toBeNull();
    expect(recentRatingDelta([])).toBeNull();
  });
});

describe('duelRatingSeries (the duel sparkline)', () => {
  /** A minimal both-sides-verified duel record from userId u1's view. */
  function duel(id: string, createdAt: string, myRatingAfter: number | null): DuelMatchRecord {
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
          score: 500,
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
          score: 400,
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

  it('is the player-side post-game rating, chronological, dropping unrated matches', () => {
    const matches = [
      duel('m2', '2026-03-02T00:00:00Z', 1520),
      duel('m1', '2026-03-01T00:00:00Z', 1510),
      duel('m3', '2026-03-03T00:00:00Z', null),
    ];
    expect(duelRatingSeries(matches, 'u1')).toEqual([1510, 1520]);
  });
});
