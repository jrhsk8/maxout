/** Checks how a loss is split into reasons. */

import { describe, expect, it } from 'vitest';

import { parseFactorBreakdown, selectRating } from './engine.js';
import { LOOKAHEAD_FACTOR, lossReasons, REST_FACTOR } from './why.js';

const total = (rows: { pts: number }[]) => rows.reduce((a, r) => a + r.pts, 0);

describe('loss reasons', () => {
  it('names the costliest parts first and closes with the rest, adding up to the loss', () => {
    const rows = lossReasons(
      {
        playerValue: -78.4,
        bestValue: 20,
        breakdown: { hole: -50, surface: 10, avgHeight: -20, coveredWell: -10, tetrisReady: 6 },
      },
      { surface: 24, avgHeight: -5, tetrisReady: 6, coveredWell: -2 },
    );
    expect(rows.map((r) => r.factor)).toEqual(['hole', 'avgHeight', 'surface', REST_FACTOR]);
    expect(rows[0].pts).toBe(-50);
    expect(total(rows)).toBe(-98);
  });

  it('names the play-ahead part, so a better-looking board cannot hide the reason', () => {
    const rows = lossReasons(
      { playerValue: 0, bestValue: 30, breakdown: { surface: 30 } },
      { surface: 23 },
    );
    expect(rows).toEqual([
      { factor: LOOKAHEAD_FACTOR, pts: -37 },
      { factor: REST_FACTOR, pts: 7 },
    ]);
    expect(total(rows)).toBe(-30);
  });

  it('stays silent with nothing to explain', () => {
    const breakdown = { surface: 5 };
    expect(lossReasons({ playerValue: 5, bestValue: 5.3, breakdown }, { surface: 5 })).toEqual([]);
    expect(lossReasons({ playerValue: 0, bestValue: 50 }, { surface: 5 })).toEqual([]);
    expect(lossReasons({ playerValue: 0, bestValue: 50, breakdown }, undefined)).toEqual([]);
  });

  it('reads the engine explanation string and carries it on a rating', () => {
    expect(parseFactorBreakdown('surface=28.47;hole=-50.00;bad;x=NaN')).toEqual({
      surface: 28.47,
      hole: -50,
    });
    expect(parseFactorBreakdown(undefined)).toEqual({});
    const rating = selectRating({
      playerMoveNoAdjustment: -31,
      bestMoveNoAdjustment: 35,
      playerExplanation: 'hole=-50.00',
    });
    expect(rating.breakdown).toEqual({ hole: -50 });
  });
});
